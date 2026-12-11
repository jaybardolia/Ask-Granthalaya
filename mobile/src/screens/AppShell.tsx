import React, { useEffect, useMemo, useState } from "react";
import { Alert, BackHandler, Platform, Text, View, useColorScheme } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { NavigationBar } from "expo-navigation-bar";
import { useNetworkState } from "expo-network";
import { ApiError, askBackend, checkBackendHealth, fetchCategories } from "../api";
import { ANSWER_COOLDOWN_MS, DAILY_QUESTION_LIMIT, QUESTION_MAX_LENGTH, QUESTION_MIN_LENGTH } from "../config";
import { DEFAULT_SETTINGS, clearSavedAnswers, clearThreads, getDailyQuestionCount, incrementDailyQuestionCount, loadSavedAnswers, loadSettings, loadThreads, removePin, saveSavedAnswers, saveSettings, saveThreads } from "../storage";
import { answerSize, fontFamilies, resolveTheme, spacing, touchTarget } from "../theme";
import type { AppSettings, CategoryOption, ChatMessage, ConversationThread, SavedAnswer } from "../types";
import { ChatScreen } from "./ChatScreen";
import { SavedScreen } from "./LibraryScreens";
import { SettingsScreen } from "./SettingsScreen";
import { HistoryDrawer } from "../components/HistoryDrawer";
import { IconButton } from "../components/IconButton";
import { useReducedMotion } from "../components/useReducedMotion";

type ViewName = "chat" | "saved" | "settings";

function createThread(): ConversationThread {
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: "New conversation", updatedAt: Date.now(), messages: [] };
}

function validateQuestion(raw: string): string {
  const value = raw.trim();
  if (value.length < QUESTION_MIN_LENGTH) return "Write at least three characters to begin.";
  if (value.length > QUESTION_MAX_LENGTH) return "Keep the question within 500 characters.";
  if (!/[\p{L}]/u.test(value)) return "Please include a word in your question.";
  if (/(?:https?:\/\/|www\.|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/\S*)?)/i.test(value)) return "Please remove links and ask about the text itself.";
  return "";
}

function isSecureUrl(value: string): boolean {
  try { return new URL(value.trim()).protocol === "https:"; } catch { return false; }
}

export function AppShell() {
  const systemColor = useColorScheme();
  const networkState = useNetworkState();
  const offline = networkState.isConnected === false;
  const reducedMotion = useReducedMotion();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [saved, setSaved] = useState<SavedAnswer[]>([]);
  const [activeThreadId, setActiveThreadId] = useState("");
  const [input, setInput] = useState("");
  const [view, setView] = useState<ViewName>("chat");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [draftUrl, setDraftUrl] = useState(DEFAULT_SETTINGS.apiBaseUrl);
  const [draftPin, setDraftPin] = useState("");
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([]);
  const [sending, setSending] = useState(false);
  const [validation, setValidation] = useState("");
  const [lastStatus, setLastStatus] = useState("");
  const [dailyCount, setDailyCount] = useState(0);
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [latestAssistantId, setLatestAssistantId] = useState<string>();

  const palette = resolveTheme(settings.theme, systemColor);
  const selectedAnswerSize = answerSize[settings.fontSize];
  const activeThread = threads.find((thread) => thread.id === activeThreadId) ?? threads[0] ?? createThread();
  const savedIds = useMemo(() => new Set(saved.map((item) => item.id)), [saved]);
  const dailyRemaining = Math.max(0, DAILY_QUESTION_LIMIT - dailyCount);
  const cooldownRemaining = Math.max(0, Math.ceil((blockedUntil - clock) / 1000));
  const statusText = cooldownRemaining > 0 ? "Please wait a moment." : lastStatus;
  const cooldownActive = cooldownRemaining > 0;
  const screenTitle = view === "chat" ? (activeThread.title || "New conversation") : view === "saved" ? "Saved answers" : "Settings";

  useEffect(() => {
    let mounted = true;
    void Promise.all([loadSettings(), loadThreads(), loadSavedAnswers(), getDailyQuestionCount()]).then(([loadedSettings, loadedThreads, loadedSaved, count]) => {
      if (!mounted) return;
      const nextThreads = loadedThreads.length ? loadedThreads : [createThread()];
      setSettings(loadedSettings);
      setDraftUrl(loadedSettings.apiBaseUrl);
      setDraftPin(loadedSettings.accessPin);
      setThreads(nextThreads);
      setActiveThreadId(nextThreads[0].id);
      setSaved(loadedSaved);
      setDailyCount(count);
      setLoading(false);
    }).catch(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (blockedUntil <= Date.now()) return;
    const timer = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(timer);
  }, [blockedUntil]);

  useEffect(() => {
    const timer = setInterval(() => { void getDailyQuestionCount().then(setDailyCount); }, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!settings.apiBaseUrl || offline) return;
    let active = true;
    void fetchCategories(settings.apiBaseUrl, settings.accessPin).then((items) => {
      if (active) setCategoryOptions([{ id: "ALL", label: "All texts" }, ...items]);
    }).catch((error: unknown) => {
      if (!active) return;
      setCategoryOptions([]);
      if (error instanceof ApiError && error.status === 401) void handleUnauthorized();
    });
    return () => { active = false; };
  // The connection fields in the dependency list also cover values used by this handler.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.apiBaseUrl, settings.accessPin, offline]);

  useEffect(() => {
    if (Platform.OS !== "android" || view === "chat") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setView("chat"); return true; });
    return () => subscription.remove();
  }, [view]);

  const persistThreads = (next: ConversationThread[]) => { setThreads(next.slice(0, 100)); void saveThreads(next.slice(0, 100)); };
  const updateSettings = (next: AppSettings) => { setSettings(next); void saveSettings(next); };

  async function handleUnauthorized() {
    const next = { ...settings, accessPin: "" };
    setSettings(next);
    setDraftPin("");
    await removePin();
    setSettingsMessage("The PIN was not accepted. Update it here to reconnect.");
    setView("settings");
  }

  const onCategory = (category: string) => updateSettings({ ...settings, selectedCategory: category });
  const handleNewConversation = () => {
    const thread = createThread();
    persistThreads([thread, ...threads]);
    setActiveThreadId(thread.id);
    setInput("");
    setValidation("");
    setLastStatus("");
    setLatestAssistantId(undefined);
    setView("chat");
    setDrawerOpen(false);
  };

  const addNotice = (threadId: string, content: string, retryQuestion?: string, baseMessages?: ChatMessage[]) => {
    const notice: ChatMessage = { id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, role: "assistant", content, kind: "notice", includeInHistory: false, retryQuestion, createdAt: Date.now() };
    persistThreads(threads.map((thread) => thread.id === threadId ? { ...thread, updatedAt: Date.now(), messages: [...(baseMessages ?? thread.messages), notice] } : thread));
    setLatestAssistantId(notice.id);
  };

  const runAsk = async (text: string, retry = false) => {
    const question = text.trim();
    if (!retry) {
      const issue = validateQuestion(question);
      if (issue) { setValidation(issue); return; }
      if (offline) { setLastStatus("Reconnect to the internet before asking."); return; }
      if (sending) return;
      if (dailyCount >= DAILY_QUESTION_LIMIT) { setValidation("You have reached today’s gentle limit. Please return tomorrow."); return; }
      if (cooldownActive) { setLastStatus("Please wait a moment."); return; }
      const previousQuestion = [...activeThread.messages].reverse().find((message) => message.role === "user" && message.includeInHistory !== false);
      if (previousQuestion?.content.trim() === question) { setValidation("That was your last question. Give it a little time before asking it again."); return; }
    }
    if (sending || offline) return;
    const threadId = activeThread.id;
    const history = retry ? activeThread.messages.filter((message) => message.kind !== "notice").slice(0, -1) : activeThread.messages;
    let requestThreadMessages = history;
    let displayedMessages = activeThread.messages;
    if (!retry) {
      const userMessage: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: question, createdAt: Date.now() };
      displayedMessages = [...activeThread.messages, userMessage];
      requestThreadMessages = activeThread.messages;
      const title = activeThread.messages.some((message) => message.role === "user") ? activeThread.title : question.slice(0, 48).trim() + (question.length > 48 ? "…" : "");
      persistThreads(threads.map((thread) => thread.id === threadId ? { ...thread, title, updatedAt: Date.now(), messages: displayedMessages } : thread));
    }
    setInput("");
    setSending(true);
    setValidation("");
    setLastStatus("");
    try {
      const result = await askBackend(settings.apiBaseUrl, settings.accessPin, question, settings.selectedCategory, requestThreadMessages);
      if (!retry) {
        setDailyCount((count) => count + 1);
        await incrementDailyQuestionCount();
      }
      const noSources = result.sources.length === 0;
      const answer: ChatMessage = { id: `a-${Date.now()}`, role: "assistant", content: result.answer, sources: result.sources, model: result.model, createdAt: Date.now(), kind: noSources ? "notice" : "message", includeInHistory: !noSources };
      const lastQuestionId = [...displayedMessages].reverse().find((message) => message.role === "user" && message.content === question)?.id;
      const priorMessages = displayedMessages.map((message) => noSources && message.id === lastQuestionId ? { ...message, includeInHistory: false } : message);
      setThreads((prev) => {
        const next = prev.map((thread) => {
          if (thread.id !== threadId) return thread;
          return { ...thread, updatedAt: Date.now(), messages: [...priorMessages, answer] };
        });
        void saveThreads(next);
        return next;
      });
      setLatestAssistantId(answer.id);
      setBlockedUntil(Date.now() + ANSWER_COOLDOWN_MS);
      if (noSources) setLastStatus("This reply has no library sources, so it will stay out of the next question’s context.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) { await handleUnauthorized(); return; }
      const message = error instanceof ApiError ? error.message : "The library could not answer right now. Please try again.";
      if (error instanceof ApiError && error.status === 429 && error.retryAfterMs !== undefined) setBlockedUntil(Date.now() + error.retryAfterMs);
      addNotice(threadId, message, question, displayedMessages);
      setLastStatus("");
    } finally { setSending(false); }
  };

  const saveAnswer = async (message: ChatMessage, question: string) => {
    const next = saved.some((item) => item.id === message.id)
      ? saved.filter((item) => item.id !== message.id)
      : [{ id: message.id, question, answer: message.content, sources: message.sources ?? [], savedAt: Date.now() }, ...saved];
    setSaved(next);
    await saveSavedAnswers(next);
  };
  const removeSaved = async (id: string) => { const next = saved.filter((item) => item.id !== id); setSaved(next); await saveSavedAnswers(next); };

  const handleTestConnection = async () => {
    if (!isSecureUrl(draftUrl)) { setSettingsMessage("Use an HTTPS library address."); return; }
    setCheckingHealth(true);
    const health = await checkBackendHealth(draftUrl, draftPin);
    setCheckingHealth(false);
    if (!health.ok && health.error?.includes("PIN")) await handleUnauthorized();
    setSettingsMessage(health.ok ? `Connected · ${health.documents ?? "Library"} documents ready.` : health.error ?? "The connection could not be checked.");
  };

  const saveConnection = async () => {
    if (!isSecureUrl(draftUrl)) { setSettingsMessage("Use an HTTPS library address."); return; }
    if (!draftPin.trim()) { setSettingsMessage("Enter the library PIN before saving the connection."); return; }
    setCheckingHealth(true);
    const health = await checkBackendHealth(draftUrl, draftPin.trim());
    setCheckingHealth(false);
    if (!health.ok) {
      if (health.error?.includes("PIN")) await handleUnauthorized();
      setSettingsMessage(health.error ?? "The connection could not be checked.");
      return;
    }
    const next = { ...settings, apiBaseUrl: draftUrl.trim().replace(/\/+$/, ""), accessPin: draftPin.trim() };
    setSettings(next);
    const ok = await saveSettings(next);
    setSettingsMessage(ok ? "Connection settings saved on this device." : "Connection saved, but local storage is unavailable.");
  };

  const clearHistory = () => Alert.alert("Clear all history?", "All conversations will be removed from this device.", [
    { text: "Cancel", style: "cancel" },
    { text: "Clear history", style: "destructive", onPress: () => { void clearThreads(); const thread = createThread(); setThreads([thread]); setActiveThreadId(thread.id); setView("chat"); } },
  ]);
  const clearSaved = () => Alert.alert("Clear saved answers?", "Saved answers will be removed from this device.", [
    { text: "Cancel", style: "cancel" },
    { text: "Clear saved", style: "destructive", onPress: () => { void clearSavedAnswers(); setSaved([]); } },
  ]);
  const deleteThread = (id: string) => {
    const remaining = threads.filter((thread) => thread.id !== id);
    const next = remaining.length ? remaining : [createThread()];
    persistThreads(next);
    if (activeThreadId === id) setActiveThreadId(next[0].id);
  };
  const openThread = (id: string) => { setActiveThreadId(id); setView("chat"); setDrawerOpen(false); };

  if (loading) return <View style={{ flex: 1, backgroundColor: palette.background }} />;
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: palette.background }}>
      <StatusBar style={settings.theme === "system" ? (systemColor === "dark" ? "light" : "dark") : settings.theme === "dark" ? "light" : "dark"} />
      <NavigationBar style={palette.background === "#1F1E1D" ? "dark" : "light"} />
      <View style={{ minHeight: touchTarget + spacing.sm, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: palette.background }}>
        <IconButton icon="menu" label="Open history drawer" palette={palette} onPress={() => setDrawerOpen(true)} />
        <Text numberOfLines={1} style={{ flex: 1, textAlign: "center", color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14, fontWeight: "500", paddingHorizontal: spacing.sm }}>{screenTitle}</Text>
        <IconButton icon="plus" label="Start a new conversation" palette={palette} onPress={handleNewConversation} />
      </View>
      <View style={{ flex: 1 }}>
        {view === "chat" && <ChatScreen messages={activeThread.messages} palette={palette} answerSize={selectedAnswerSize} readingFont={settings.readingFont} reducedMotion={reducedMotion} categoryOptions={categoryOptions} selectedCategory={settings.selectedCategory} onCategory={onCategory} input={input} setInput={(value) => { setInput(value); setValidation(""); }} onSend={(text) => void runAsk(text ?? input)} sending={sending} offline={offline} cooldownActive={cooldownActive} statusText={statusText} validation={validation} savedIds={savedIds} onSave={(message, question) => void saveAnswer(message, question)} onRetry={(question) => void runAsk(question, true)} latestAssistantId={latestAssistantId} dailyRemaining={dailyRemaining} />}
        {view === "saved" && <SavedScreen answers={saved} palette={palette} answerSize={selectedAnswerSize} readingFont={settings.readingFont} reducedMotion={reducedMotion} onRemove={(id) => void removeSaved(id)} />}
        {view === "settings" && <SettingsScreen settings={settings} setSettings={updateSettings} draftUrl={draftUrl} setDraftUrl={setDraftUrl} draftPin={draftPin} setDraftPin={setDraftPin} palette={palette} healthMessage={settingsMessage} checking={checkingHealth} onTest={() => void handleTestConnection()} onSaveConnection={() => void saveConnection()} onClearHistory={clearHistory} onClearSaved={clearSaved} />}
      </View>
      <HistoryDrawer visible={drawerOpen} palette={palette} reducedMotion={reducedMotion} threads={threads} activeId={activeThreadId} onClose={() => setDrawerOpen(false)} onNew={handleNewConversation} onOpen={openThread} onDelete={deleteThread} onNavigate={(destination) => setView(destination)} />
    </SafeAreaView>
  );
}
