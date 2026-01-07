import React, { useEffect, useMemo, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import { getLocaleID } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";

const roots = new WeakMap<HTMLDivElement, Root>();
const selectionListeners = new Set<(text: string) => void>();
let latestSelection = "";
let selectionHandlerRegistered = false;
let selectionHandler:
  | _ZoteroTypes.Reader.EventHandler<"renderTextSelectionPopup">
  | null = null;

const containerStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "12px 10px",
  fontSize: 13,
};

const sectionStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  padding: 10,
  borderRadius: 8,
  background: "rgba(0, 0, 0, 0.04)",
};

const labelStyle: React.CSSProperties = {
  fontWeight: 600,
  marginBottom: 2,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid rgba(0, 0, 0, 0.2)",
  borderRadius: 6,
  padding: "6px 8px",
  fontSize: 12,
  background: "white",
};

const helpTextStyle: React.CSSProperties = {
  color: "rgba(0, 0, 0, 0.65)",
  fontSize: 11,
};

const buttonRowStyle: React.CSSProperties = {
  display: "flex",
  gap: 8,
  justifyContent: "flex-end",
};

const buttonStyle: React.CSSProperties = {
  border: "1px solid rgba(0, 0, 0, 0.2)",
  borderRadius: 6,
  padding: "6px 10px",
  background: "white",
  cursor: "pointer",
  fontSize: 12,
};

const monoBlockStyle: React.CSSProperties = {
  border: "1px dashed rgba(0, 0, 0, 0.2)",
  borderRadius: 8,
  padding: 10,
  minHeight: 70,
  whiteSpace: "pre-wrap",
  background: "rgba(255, 255, 255, 0.6)",
};

type StatusState = {
  kind: "idle" | "saving" | "testing" | "success" | "error";
  message: string;
};

type ItemSummary = {
  title: string;
  abstractNote: string;
  keywords: string;
};

const defaultEndpoint = "https://api.openai.com/v1";
const defaultModel = "gpt-4o-mini";

function normalizeEndpoint(endpoint: string) {
  return endpoint.trim().replace(/\/+$/, "");
}

function buildChatCompletionsUrl(endpoint: string) {
  const normalized = normalizeEndpoint(endpoint);
  if (!normalized) {
    return "";
  }
  if (normalized.endsWith("/chat/completions")) {
    return normalized;
  }
  return `${normalized}/chat/completions`;
}

async function testChatCompletions(
  endpoint: string,
  apiKey: string,
  model: string,
) {
  const url = buildChatCompletionsUrl(endpoint);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 1,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const detail = errorText ? `: ${errorText}` : "";
    throw new Error(`${response.status} ${response.statusText}${detail}`);
  }
}

function updateSelection(text: string) {
  latestSelection = text;
  for (const listener of selectionListeners) {
    listener(text);
  }
}

function subscribeSelection(listener: (text: string) => void) {
  selectionListeners.add(listener);
  listener(latestSelection);
  return () => selectionListeners.delete(listener);
}

function ensureSelectionHandler() {
  if (selectionHandlerRegistered) {
    return;
  }
  selectionHandlerRegistered = true;
  selectionHandler = (event) => {
    const text = event.params.annotation?.text?.trim() || "";
    updateSelection(text);
  };
  Zotero.Reader.registerEventListener(
    "renderTextSelectionPopup",
    selectionHandler,
    addon.data.config.addonID,
  );
}

function getItemSummary(item?: Zotero.Item | null): ItemSummary {
  if (!item) {
    return {
      title: "",
      abstractNote: "",
      keywords: "",
    };
  }
  const title = item.getField("title") || "";
  const abstractNote = item.getField("abstractNote") || "";
  const tags = item
    .getTags()
    .map((tag) => tag.tag)
    .filter(Boolean)
    .join("; ");
  return {
    title,
    abstractNote,
    keywords: tags,
  };
}

function AiReaderPanel({ item }: { item?: Zotero.Item | null }) {
  const [endpoint, setEndpoint] = useState(
    getPref("aiEndpoint") || defaultEndpoint,
  );
  const [apiKey, setApiKey] = useState(getPref("aiApiKey") || "");
  const [model, setModel] = useState(getPref("aiModel") || defaultModel);
  const [status, setStatus] = useState<StatusState>({
    kind: "idle",
    message: "尚未保存配置",
  });
  const [selectionText, setSelectionText] = useState("");

  const summary = useMemo(() => getItemSummary(item), [item]);

  const preview = useMemo(() => {
    if (!endpoint || !model) {
      return "请填写 API 地址与模型名称";
    }
    return `POST ${buildChatCompletionsUrl(endpoint)}`;
  }, [endpoint, model]);

  const statusColor = useMemo(() => {
    switch (status.kind) {
      case "error":
        return "#b42318";
      case "success":
        return "#027a48";
      case "testing":
      case "saving":
        return "#344054";
      default:
        return "rgba(0, 0, 0, 0.65)";
    }
  }, [status.kind]);

  useEffect(() => {
    const unsubscribe = subscribeSelection(setSelectionText);
    return () => unsubscribe();
  }, []);

  const handleSave = () => {
    const trimmedEndpoint = normalizeEndpoint(endpoint) || defaultEndpoint;
    const trimmedModel = model.trim() || defaultModel;
    setStatus({ kind: "saving", message: "正在保存配置..." });
    setPref("aiEndpoint", trimmedEndpoint);
    setPref("aiApiKey", apiKey.trim());
    setPref("aiModel", trimmedModel);
    setEndpoint(trimmedEndpoint);
    setModel(trimmedModel);
    setStatus({ kind: "success", message: "配置已保存" });
  };

  const handleTest = async () => {
    const trimmedKey = apiKey.trim();
    const trimmedEndpoint = normalizeEndpoint(endpoint) || defaultEndpoint;
    const trimmedModel = model.trim() || defaultModel;

    if (!trimmedKey) {
      setStatus({ kind: "error", message: "请先填写 API Key" });
      return;
    }

    setStatus({ kind: "testing", message: "正在测试连接..." });

    try {
      await testChatCompletions(trimmedEndpoint, trimmedKey, trimmedModel);
      setStatus({ kind: "success", message: "连接成功" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus({ kind: "error", message: `连接失败：${message}` });
    }
  };

  return (
    <div style={containerStyle}>
      <section style={sectionStyle}>
        <div style={labelStyle}>文献信息</div>
        <div>
          <div style={helpTextStyle}>标题</div>
          <div style={monoBlockStyle}>{summary.title || "暂无标题"}</div>
        </div>
        <div>
          <div style={helpTextStyle}>摘要</div>
          <div style={monoBlockStyle}>{summary.abstractNote || "暂无摘要"}</div>
        </div>
        <div>
          <div style={helpTextStyle}>关键词</div>
          <div style={monoBlockStyle}>{summary.keywords || "暂无关键词"}</div>
        </div>
      </section>
      <section style={sectionStyle}>
        <div style={labelStyle}>当前选中文本</div>
        <div style={monoBlockStyle}>
          {selectionText || "在阅读器中选中文本后会显示在这里。"}
        </div>
      </section>
      <section style={sectionStyle}>
        <div style={labelStyle}>OpenAI 兼容 API 设置</div>
        <label>
          API 地址
          <input
            style={inputStyle}
            type="text"
            placeholder={defaultEndpoint}
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
          />
        </label>
        <label>
          API Key
          <input
            style={inputStyle}
            type="password"
            placeholder="sk-..."
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        <label>
          模型
          <input
            style={inputStyle}
            type="text"
            placeholder={defaultModel}
            value={model}
            onChange={(event) => setModel(event.target.value)}
          />
        </label>
        <div style={helpTextStyle}>预览：{preview}</div>
        <div style={buttonRowStyle}>
          <button style={buttonStyle} type="button" onClick={handleTest}>
            测试连接
          </button>
          <button style={buttonStyle} type="button" onClick={handleSave}>
            保存配置
          </button>
        </div>
        <div style={{ ...helpTextStyle, color: statusColor }}>
          {status.message}
        </div>
      </section>
      <section style={sectionStyle}>
        <div style={labelStyle}>阅读助手</div>
        <div style={helpTextStyle}>
          这里将显示摘要、选中文本或截图后的 AI 反馈区域。
        </div>
        <div style={monoBlockStyle}>准备就绪，等待输入。</div>
      </section>
    </div>
  );
}

export function registerAiReaderPanel() {
  ensureSelectionHandler();
  Zotero.ItemPaneManager.registerSection({
    paneID: "ai-assistant",
    pluginID: addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-ai-assistant-head-text"),
      icon: "chrome://zotero/skin/16/universal/book.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-ai-assistant-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/search.svg",
    },
    bodyXHTML:
      '<html:div id="ai-assistant-root" style="width: 100%;"></html:div>',
    onRender: ({ body, setEnabled, tabType, item }) => {
      setEnabled(tabType === "reader");
      const container = body.querySelector(
        "#ai-assistant-root",
      ) as HTMLDivElement | null;
      if (!container) {
        return;
      }
      let root = roots.get(container);
      if (!root) {
        root = createRoot(container);
        roots.set(container, root);
      }
      root.render(<AiReaderPanel item={item} />);
    },
    onDestroy: ({ body }) => {
      const container = body.querySelector(
        "#ai-assistant-root",
      ) as HTMLDivElement | null;
      if (!container) {
        return;
      }
      const root = roots.get(container);
      if (root) {
        root.unmount();
        roots.delete(container);
      }
    },
  });
}
