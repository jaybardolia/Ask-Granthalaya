import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { askBackend, checkBackendHealth } from "./src/api";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadThreads,
  saveSettings,
  saveThreads,
} from "./src/storage";
import {
  CATEGORY_OPTIONS,
  type AppSettings,
  type ChatMessage,
  type ConversationThread,
  type SourceExcerpt,
} from "./src/types";

const STARTER_PROMPTS = [
  "In the Svacchanda Tantra and Kashmir Shaivism, what does Bha-Ra-Va signify?",
  "What is the symbolic meaning of Bhairava's kapala and trishula in Kalabhairavashtakam?",
  "How do contemporary guides distinguish genuine devata upasana from chasing experiences?",
];

function createThread(): ConversationThread {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: "New Reflection",
    updatedAt: Date.now(),
    messages: [],
  };
}

function SourceList({ sources }: { sources: SourceExcerpt[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!sources || sources.length === 0) return null;

  return (
    <View style={styles.sourcesWrap}>
      <Pressable onPress={() => setExpanded((v) => !v)} style={styles.sourcesToggle}>
        <Text style={styles.sourcesToggleText}>
          {expanded ? "Hide" : "View"} Sources ({sources.length})
        </Text>
      </Pressable>
      {expanded &&
        sources.map((src, idx) => (
          <View key={`${src.id}-${idx}`} style={styles.sourceCard}>
            <Text style={styles.sourceTitle}>{src.book_title}</Text>
            <Text style={styles.sourceMeta}>
              {src.category}
              {src.section_heading ? `  •  ${src.section_heading}` : ""}
            </Text>
            <Text style={styles.sourceExcerpt}>{src.excerpt}</Text>
          </View>
        ))}
    </View>
  );
}

function MainScreen() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState("");
  const [draftPin, setDraftPin] = useState("");
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const listRef = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    (async () => {
      const [loadedSettings, loadedThreads] = await Promise.all([
        loadSettings(),
        loadThreads(),
      ]);
      setSettings(loadedSettings);
      setDraftUrl(loadedSettings.apiBaseUrl);
      setDraftPin(loadedSettings.accessPin);

      if (loadedThreads.length > 0) {
        setThreads(loadedThreads);
        setActiveThreadId(loadedThreads[0].id);
      } else {
        const fresh = createThread();
        setThreads([fresh]);
        setActiveThreadId(fresh.id);
      }
    })();
  }, []);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || createThread();

  const updateThreads = (next: ConversationThread[]) => {
    setThreads(next);
    void saveThreads(next);
  };

  const handleSelectCategory = (categoryId: string) => {
    const next = { ...settings, selectedCategory: categoryId };
    setSettings(next);
    void saveSettings(next);
  };

  const handleNewChat = () => {
    const fresh = createThread();
    const next = [fresh, ...threads];
    updateThreads(next);
    setActiveThreadId(fresh.id);
    setHistoryOpen(false);
  };

  const handleDeleteThread = (id: string) => {
    const remaining = threads.filter((t) => t.id !== id);
    if (remaining.length === 0) {
      const fresh = createThread();
      updateThreads([fresh]);
      setActiveThreadId(fresh.id);
      return;
    }
    updateThreads(remaining);
    if (activeThreadId === id) {
      setActiveThreadId(remaining[0].id);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const question = (overrideText ?? input).trim();
    if (!question || loading) return;

    if (!settings.apiBaseUrl.trim()) {
      setSettingsOpen(true);
      Alert.alert(
        "Connect Backend",
        "Add your Vercel backend URL in Settings before asking a question."
      );
      return;
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: question,
      createdAt: Date.now(),
    };

    const prevMessages = activeThread.messages;
    const withUserMessages = [...prevMessages, userMsg];
    const updatedTitle =
      prevMessages.length === 0
        ? question.slice(0, 46) + (question.length > 46 ? "..." : "")
        : activeThread.title;

    const afterUserThreads = threads.map((t) =>
      t.id === activeThread.id
        ? { ...t, title: updatedTitle, updatedAt: Date.now(), messages: withUserMessages }
        : t
    );
    updateThreads(afterUserThreads);
    if (!overrideText) setInput("");
    setLoading(true);

    try {
      const result = await askBackend(
        settings.apiBaseUrl,
        settings.accessPin,
        question,
        settings.selectedCategory,
        prevMessages
      );

      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: result.answer,
        sources: result.sources,
        model: result.model,
        createdAt: Date.now(),
      };

      const afterBotThreads = afterUserThreads.map((t) =>
        t.id === activeThread.id
          ? { ...t, updatedAt: Date.now(), messages: [...withUserMessages, botMsg] }
          : t
      );
      updateThreads(afterBotThreads);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: "assistant",
        content: `Unable to complete this request: ${message}`,
        createdAt: Date.now(),
      };
      const afterErrThreads = afterUserThreads.map((t) =>
        t.id === activeThread.id
          ? { ...t, updatedAt: Date.now(), messages: [...withUserMessages, errMsg] }
          : t
      );
      updateThreads(afterErrThreads);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    const next: AppSettings = {
      ...settings,
      apiBaseUrl: draftUrl.trim().replace(/\/+$/, ""),
      accessPin: draftPin.trim(),
    };
    setSettings(next);
    await saveSettings(next);
    setSettingsOpen(false);
  };

  const handleTestConnection = async () => {
    setCheckingHealth(true);
    setHealthStatus(null);
    const res = await checkBackendHealth(draftUrl);
    if (res.ok) {
      setHealthStatus(
        `Connected — ${res.documents ?? 0} documents (${res.chunks ?? 0} chunks) ready on ${res.chatModel || "Gemini"}.`
      );
    } else {
      setHealthStatus(`Error: ${res.error}`);
    }
    setCheckingHealth(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Ask Granthalaya</Text>
          <Text style={styles.headerSub}>Bhairav Sadhna Companion</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={() => setHistoryOpen(true)} style={styles.iconBtn}>
            <Text style={styles.iconBtnText}>History</Text>
          </Pressable>
          <Pressable onPress={handleNewChat} style={styles.iconBtn}>
            <Text style={styles.iconBtnText}>+ New</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setDraftUrl(settings.apiBaseUrl);
              setDraftPin(settings.accessPin);
              setHealthStatus(null);
              setSettingsOpen(true);
            }}
            style={styles.iconBtn}
          >
            <Text style={styles.iconBtnText}>Setup</Text>
          </Pressable>
        </View>
      </View>

      {/* Category Filter Strip */}
      <View style={styles.catBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          {CATEGORY_OPTIONS.map((cat) => {
            const active = settings.selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => handleSelectCategory(cat.id)}
                style={[styles.catChip, active && styles.catChipActive]}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Chat Area */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {activeThread.messages.length === 0 ? (
          <ScrollView contentContainerStyle={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>Quiet contemplation from your texts</Text>
            <Text style={styles.emptyBody}>
              Ask about symbolism, Trika philosophy, stotra meanings, or sadhna guidance.
              Every answer stays grounded in your uploaded Granthalaya corpus.
            </Text>

            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>
                Note: For specific mantras, vidhi, timings, or personal ritual rules, always
                verify directly against the primary text or with your guru.
              </Text>
            </View>

            <Text style={styles.starterHeader}>Suggested reflections</Text>
            {STARTER_PROMPTS.map((prompt) => (
              <Pressable
                key={prompt}
                onPress={() => void handleSend(prompt)}
                style={styles.starterCard}
              >
                <Text style={styles.starterText}>{prompt}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <FlatList
            ref={listRef}
            data={activeThread.messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.chatList}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            renderItem={({ item }) => {
              const isUser = item.role === "user";
              return (
                <View
                  style={[
                    styles.bubble,
                    isUser ? styles.userBubble : styles.botBubble,
                  ]}
                >
                  <Text style={styles.roleLabel}>
                    {isUser ? "You" : "Granthalaya"}
                  </Text>
                  <Text style={isUser ? styles.userText : styles.botText}>
                    {item.content}
                  </Text>
                  {!isUser && item.sources && <SourceList sources={item.sources} />}
                </View>
              );
            }}
          />
        )}

        {loading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator color="#D49A58" size="small" />
            <Text style={styles.loadingText}>Searching texts and reflecting...</Text>
          </View>
        )}

        {/* Composer */}
        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask from your texts..."
            placeholderTextColor="#8B7E72"
            multiline
            maxLength={1800}
            style={styles.input}
          />
          <Pressable
            onPress={() => void handleSend()}
            disabled={loading || !input.trim()}
            style={[
              styles.sendBtn,
              (loading || !input.trim()) && styles.sendBtnDisabled,
            ]}
          >
            <Text style={styles.sendBtnText}>Ask</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Settings Modal */}
      <Modal visible={settingsOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Backend Setup</Text>
            <Text style={styles.fieldLabel}>Vercel Backend URL</Text>
            <TextInput
              value={draftUrl}
              onChangeText={setDraftUrl}
              placeholder="https://ask-granthalaya.vercel.app"
              placeholderTextColor="#7C7064"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.fieldInput}
            />

            <Text style={styles.fieldLabel}>Access PIN (APP_ACCESS_PIN)</Text>
            <TextInput
              value={draftPin}
              onChangeText={setDraftPin}
              placeholder="Enter personal PIN"
              placeholderTextColor="#7C7064"
              secureTextEntry
              autoCapitalize="none"
              style={styles.fieldInput}
            />

            <Pressable
              onPress={() => void handleTestConnection()}
              style={styles.testBtn}
              disabled={checkingHealth}
            >
              <Text style={styles.testBtnText}>
                {checkingHealth ? "Checking..." : "Test Connection"}
              </Text>
            </Pressable>

            {healthStatus && <Text style={styles.healthText}>{healthStatus}</Text>}

            <View style={styles.modalFooter}>
              <Pressable
                onPress={() => setSettingsOpen(false)}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={() => void handleSaveSettings()} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* History Modal */}
      <Modal visible={historyOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "75%" }]}>
            <Text style={styles.modalTitle}>Saved Reflections</Text>
            <FlatList
              data={threads}
              keyExtractor={(t) => t.id}
              renderItem={({ item }) => (
                <View style={styles.historyRow}>
                  <Pressable
                    style={styles.flex}
                    onPress={() => {
                      setActiveThreadId(item.id);
                      setHistoryOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.historyTitle,
                        item.id === activeThread.id && { color: "#D49A58" },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {item.messages.length} messages
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleDeleteThread(item.id)}
                    style={styles.deleteBtn}
                  >
                    <Text style={styles.deleteBtnText}>Delete</Text>
                  </Pressable>
                </View>
              )}
            />
            <Pressable
              onPress={() => setHistoryOpen(false)}
              style={[styles.secondaryBtn, { marginTop: 12, alignSelf: "flex-end" }]}
            >
              <Text style={styles.secondaryBtnText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: "#14110F" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#28211C",
  },
  headerLeft: { flexShrink: 1 },
  headerTitle: { color: "#F2E9DD", fontSize: 18, fontWeight: "700" },
  headerSub: { color: "#A99B8B", fontSize: 12, marginTop: 1 },
  headerActions: { flexDirection: "row", gap: 6 },
  iconBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#221C18",
    borderWidth: 1,
    borderColor: "#332A24",
  },
  iconBtnText: { color: "#E5D8C8", fontSize: 12, fontWeight: "600" },
  catBar: {
    borderBottomWidth: 1,
    borderBottomColor: "#221C18",
    paddingVertical: 8,
  },
  catScroll: { paddingHorizontal: 14, gap: 8 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#1E1916",
    borderWidth: 1,
    borderColor: "#312822",
  },
  catChipActive: {
    backgroundColor: "#3D2B1A",
    borderColor: "#D49A58",
  },
  catChipText: { color: "#AEA192", fontSize: 12, fontWeight: "500" },
  catChipTextActive: { color: "#F5C68C", fontWeight: "700" },
  emptyWrap: { padding: 20, gap: 14 },
  emptyTitle: { color: "#F2E9DD", fontSize: 20, fontWeight: "600" },
  emptyBody: { color: "#BFB2A3", fontSize: 14, lineHeight: 21 },
  noticeBox: {
    backgroundColor: "#1D1713",
    borderLeftWidth: 3,
    borderLeftColor: "#D49A58",
    padding: 12,
    borderRadius: 8,
  },
  noticeText: { color: "#CBBBA8", fontSize: 12, lineHeight: 18 },
  starterHeader: {
    color: "#A99B8B",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 6,
  },
  starterCard: {
    backgroundColor: "#1E1916",
    borderWidth: 1,
    borderColor: "#302721",
    padding: 13,
    borderRadius: 12,
  },
  starterText: { color: "#E8DDD0", fontSize: 14, lineHeight: 20 },
  chatList: { padding: 14, gap: 12 },
  bubble: {
    padding: 14,
    borderRadius: 14,
    maxWidth: "94%",
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#2B221B",
    borderWidth: 1,
    borderColor: "#423328",
  },
  botBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#1C1714",
    borderWidth: 1,
    borderColor: "#2C241E",
    width: "100%",
  },
  roleLabel: {
    color: "#D49A58",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  userText: { color: "#F4ECE1", fontSize: 15, lineHeight: 22 },
  botText: { color: "#EAE0D3", fontSize: 15, lineHeight: 23 },
  sourcesWrap: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#2B231D" },
  sourcesToggle: { paddingVertical: 4 },
  sourcesToggleText: { color: "#D49A58", fontSize: 12, fontWeight: "600" },
  sourceCard: {
    marginTop: 8,
    backgroundColor: "#151210",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#2A221D",
  },
  sourceTitle: { color: "#F0E4D5", fontSize: 12, fontWeight: "700" },
  sourceMeta: { color: "#9C8E7E", fontSize: 11, marginTop: 2, marginBottom: 4 },
  sourceExcerpt: { color: "#C5B8A8", fontSize: 12, lineHeight: 18 },
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  loadingText: { color: "#B8A998", fontSize: 13 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#261F1B",
    backgroundColor: "#171311",
  },
  input: {
    flex: 1,
    backgroundColor: "#221C18",
    color: "#F2E9DD",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 110,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "#332A24",
  },
  sendBtn: {
    backgroundColor: "#C88743",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  sendBtnDisabled: { opacity: 0.45 },
  sendBtnText: { color: "#14110F", fontWeight: "700", fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: "#1C1714",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#332A24",
  },
  modalTitle: { color: "#F2E9DD", fontSize: 18, fontWeight: "700", marginBottom: 14 },
  fieldLabel: { color: "#BFB2A3", fontSize: 12, marginBottom: 6, marginTop: 8 },
  fieldInput: {
    backgroundColor: "#14110F",
    color: "#F2E9DD",
    borderWidth: 1,
    borderColor: "#332A24",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  testBtn: {
    marginTop: 12,
    backgroundColor: "#28211C",
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#3E332B",
  },
  testBtnText: { color: "#E8DDD0", fontSize: 13, fontWeight: "600" },
  healthText: { color: "#D49A58", fontSize: 12, marginTop: 10, lineHeight: 18 },
  modalFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#26201C",
  },
  secondaryBtnText: { color: "#D8CBB9", fontWeight: "600" },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#C88743",
  },
  primaryBtnText: { color: "#14110F", fontWeight: "700" },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#29221D",
    gap: 10,
  },
  historyTitle: { color: "#EFE6DA", fontSize: 14, fontWeight: "600" },
  historyMeta: { color: "#8E8072", fontSize: 12, marginTop: 2 },
  deleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#2C1D1B",
  },
  deleteBtnText: { color: "#E58B80", fontSize: 12 },
});
