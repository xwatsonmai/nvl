import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyAnnotationSuggestionToText,
  buildCrossChapterCharacterReferences,
  extractCleanCopyText,
  parseNvlDocument,
  resolveAnnotationsForDocument,
  updateFrontmatterInText,
  type NvlAnnotationBatchPayload,
  type NvlAnnotationInput,
  type NvlCharacterContextItem,
  type NvlCleanCopyResult,
  type NvlViewMode,
  type ResolvedNvlAnnotation,
} from './nvl-core/index.ts';
import { INITIAL_NVL_FILES, type StudioFileEntry } from './sampleChapters.ts';
import { INITIAL_AI_ANNOTATIONS } from './sampleAnnotations.ts';
import {
  NvlLiveEditor,
  type CmdClickCharacterPayload,
  type JumpRequest,
} from './components/NvlLiveEditor.tsx';
import { NvlReadingView } from './components/NvlReadingView.tsx';
import { CharacterPopover } from './components/CharacterPopover.tsx';
import {
  CharacterReferencePeek,
  type PeekAnchorRect,
} from './components/CharacterReferencePeek.tsx';
import { AnnotationFloatingCard } from './components/AnnotationFloatingCard.tsx';
import { AnnotationPanel } from './components/AnnotationPanel.tsx';

export interface NvlHostBridgeAPI {
  pushAnnotations: (
    annotations: NvlAnnotationInput[] | NvlAnnotationBatchPayload,
    targetFileIdOrName?: string
  ) => void;
  clearAnnotations: (targetFileIdOrName?: string) => void;
  getAnnotations: () => ResolvedNvlAnnotation[];
  getCleanManuscript: () => string;
}

declare global {
  interface Window {
    nvlAPI?: NvlHostBridgeAPI;
  }
}

interface ActivePeekState {
  characterName: string;
  originFileId: string;
  originOffset?: number;
  originLine?: number;
  anchor: PeekAnchorRect | null;
}

interface BackLocationState {
  fileId: string;
  fileName: string;
  lineNumber: number;
  fromOffset: number;
}

export const App: React.FC = () => {
  const [files, setFiles] = useState<StudioFileEntry[]>(INITIAL_NVL_FILES);
  const [activeFileId, setActiveFileId] = useState<string>(
    INITIAL_NVL_FILES[0].id
  );
  const [mode, setMode] = useState<NvlViewMode>('write');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // 排印与主题偏好（默认采用推荐的书卷宋体 + 晨雾纸张）
  const [novelFont, setNovelFont] = useState<'serif' | 'sans'>('serif');
  const [highlightsEnabled, setHighlightsEnabled] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  );

  // 角色名录浮层、AI 批注系统、聚光、跨章脉络 Peek 与跳转回退栈
  const [rosterOpen, setRosterOpen] = useState(false);
  const [annPanelOpen, setAnnPanelOpen] = useState(false);
  const [annotationsVisible, setAnnotationsVisible] = useState(true);
  const [externalAnnsByFile, setExternalAnnsByFile] = useState<
    Record<string, NvlAnnotationInput[]>
  >(() => structuredClone(INITIAL_AI_ANNOTATIONS));
  const [activeAnnCard, setActiveAnnCard] = useState<{
    annotation: ResolvedNvlAnnotation;
    anchor: PeekAnchorRect;
  } | null>(null);
  const [selectedQuote, setSelectedQuote] = useState('');

  const [spotlightCharId, setSpotlightCharId] = useState<string | null>(null);
  const [jumpRequest, setJumpRequest] = useState<JumpRequest | null>(null);
  const [isCmdHeld, setIsCmdHeld] = useState(false);
  const [activePeek, setActivePeek] = useState<ActivePeekState | null>(null);
  const [peekDocked, setPeekDocked] = useState(false);
  const [backLocation, setBackLocation] = useState<BackLocationState | null>(
    null
  );
  const occCursorMapRef = useRef<Map<string, number>>(new Map());
  const jumpSeqRef = useRef(0);

  // 轻量底部提示条
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2200);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // 点击空白处收起角色名录浮层与批注面板
  useEffect(() => {
    if (!rosterOpen && !annPanelOpen) return;
    const handleOutside = () => {
      setRosterOpen(false);
      setAnnPanelOpen(false);
    };
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [rosterOpen, annPanelOpen]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? files[0],
    [files, activeFileId]
  );

  const parsedDoc = useMemo(
    () => parseNvlDocument(activeFile.content),
    [activeFile.content]
  );

  const activeExternalAnnotations = useMemo(
    () => externalAnnsByFile[activeFile.id] ?? [],
    [externalAnnsByFile, activeFile.id]
  );

  const resolvedAnnotations = useMemo(
    () => resolveAnnotationsForDocument(parsedDoc, activeExternalAnnotations),
    [parsedDoc, activeExternalAnnotations]
  );

  // 跨章节角色脉络聚合计算（包含所有 .nvl 章节及其别名）
  const peekReport = useMemo(() => {
    if (!activePeek) return null;
    return buildCrossChapterCharacterReferences(
      files.map((f) => ({
        fileId: f.id,
        fileName: f.name,
        content: f.content,
        parsed: f.id === activeFile.id ? parsedDoc : undefined,
      })),
      activePeek.characterName
    );
  }, [activePeek, files, activeFile.id, parsedDoc]);

  const updateActiveContent = useCallback(
    (nextContent: string) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === activeFile.id ? { ...f, content: nextContent } : f
        )
      );
    },
    [activeFile.id]
  );

  const handleCleanCopyFeedback = useCallback(
    (res: NvlCleanCopyResult) => {
      const skippedParts: string[] = [];
      if (res.skippedCommentCount > 0) {
        skippedParts.push(`已跳过 ${res.skippedCommentCount} 处 // 暗注`);
      }
      if (res.skippedFrontmatter) {
        skippedParts.push('已跳过头部元数据');
      }
      if (skippedParts.length > 0) {
        showToast(`已复制净稿（${skippedParts.join('，')}）`);
      } else {
        showToast('已复制净稿，可直接粘贴至作家助手');
      }
    },
    [showToast]
  );

  const handleCopyFullCleanManuscript = useCallback(async () => {
    const res = extractCleanCopyText(activeFile.content);
    await navigator.clipboard?.writeText(res.cleanText);
    handleCleanCopyFeedback(res);
  }, [activeFile.content, handleCleanCopyFeedback]);

  const handleDownloadNvl = useCallback(() => {
    const blob = new Blob([activeFile.content], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name.endsWith('.nvl')
      ? activeFile.name
      : `${activeFile.name}.nvl`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出 ${a.download}`);
  }, [activeFile, showToast]);

  const handleCreateNewChapter = useCallback(() => {
    const idx = files.length + 1;
    const padded = String(idx).padStart(2, '0');
    const newId = `ch-${Date.now()}`;
    const template = `第${idx}章 新章节标题\n\n// 在此记录本章大纲或伏笔（全选复制时会自动跳过）\n在此直接开始写作，段首会自动缩进两字符，角色出场会自动检测高亮。\n`;
    setFiles((prev) => [
      ...prev,
      {
        id: newId,
        name: `${padded}_未命名章节.nvl`,
        content: template,
      },
    ]);
    setActiveFileId(newId);
    setMode('write');
    setSpotlightCharId(null);
  }, [files.length]);

  const importLocalFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const imported: StudioFileEntry[] = [];
      for (const file of Array.from(fileList)) {
        const text = await file.text();
        const baseName = file.name.replace(/\.(txt|md|novel)$/i, '.nvl');
        const finalName = baseName.endsWith('.nvl')
          ? baseName
          : `${baseName}.nvl`;
        imported.push({
          id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: finalName,
          content: text,
        });
      }
      if (imported.length > 0) {
        setFiles((prev) => [...prev, ...imported]);
        setActiveFileId(imported[0].id);
        setSpotlightCharId(null);
        showToast(`已载入 ${imported[0].name}`);
      }
    },
    [showToast]
  );

  const triggerJump = useCallback((from: number, lineNumber: number) => {
    jumpSeqRef.current += 1;
    setJumpRequest({
      from,
      lineNumber,
      seq: jumpSeqRef.current,
    });
  }, []);

  const handleReturnBackLocation = useCallback(() => {
    if (!backLocation) return;
    const dest = backLocation;
    setBackLocation(null);
    setActiveFileId(dest.fileId);
    window.setTimeout(() => {
      triggerJump(dest.fromOffset, dest.lineNumber);
    }, 25);
  }, [backLocation, triggerJump]);

  const handleCmdClickCharacter = useCallback(
    (payload: CmdClickCharacterPayload) => {
      setRosterOpen(false);
      setAnnPanelOpen(false);
      setActiveAnnCard(null);
      setActivePeek({
        characterName: payload.characterName,
        originFileId: activeFile.id,
        originOffset: payload.fromOffset,
        originLine: payload.lineNumber,
        anchor: payload.anchor,
      });
    },
    [activeFile.id]
  );

  const handlePushAnnotations = useCallback(
    (inputs: NvlAnnotationInput[], replaceAll = false, targetFileKey?: string) => {
      const targetFile =
        (targetFileKey &&
          files.find(
            (f) => f.id === targetFileKey || f.name === targetFileKey
          )) ||
        activeFile;

      const normalized = inputs.map((item, idx) => ({
        ...item,
        id: item.id || `api-${Date.now()}-${idx}`,
      }));

      setExternalAnnsByFile((prev) => ({
        ...prev,
        [targetFile.id]: replaceAll
          ? normalized
          : [...(prev[targetFile.id] ?? []), ...normalized],
      }));
      setAnnotationsVisible(true);
    },
    [activeFile, files]
  );

  const handleAcceptAnnotation = useCallback(
    (ann: ResolvedNvlAnnotation) => {
      if (ann.suggestion === undefined) return;
      const nextText = applyAnnotationSuggestionToText(activeFile.content, ann);
      updateActiveContent(nextText);

      if (ann.origin === 'external') {
        setExternalAnnsByFile((prev) => ({
          ...prev,
          [activeFile.id]: (prev[activeFile.id] ?? []).filter(
            (item) => item.id !== ann.id && item.quote.trim() !== ann.quote
          ),
        }));
      }
      setActiveAnnCard(null);
      showToast(`已采纳替换：「${ann.quote}」→「${ann.suggestion}」`);
    },
    [activeFile.content, activeFile.id, showToast, updateActiveContent]
  );

  const handleDismissAnnotation = useCallback(
    (ann: ResolvedNvlAnnotation) => {
      if (ann.origin === 'external') {
        setExternalAnnsByFile((prev) => ({
          ...prev,
          [activeFile.id]: (prev[activeFile.id] ?? []).filter(
            (item) => item.id !== ann.id && item.quote.trim() !== ann.quote
          ),
        }));
      } else if (ann.directiveLineRange) {
        // 移除内联 // @... 指令行
        const raw = activeFile.content;
        let delFrom = ann.directiveLineRange.from;
        let delTo = ann.directiveLineRange.to;
        if (raw[delTo] === '\n') delTo += 1;
        else if (raw[delTo] === '\r' && raw[delTo + 1] === '\n') delTo += 2;
        updateActiveContent(raw.slice(0, delFrom) + raw.slice(delTo));
      }
      setActiveAnnCard(null);
    },
    [activeFile.content, activeFile.id, updateActiveContent]
  );

  // 挂载预留的全局 window.nvlAPI 与 CustomEvent('nvl:annotations') 宿主桥接接口
  useEffect(() => {
    window.nvlAPI = {
      pushAnnotations: (payload, targetFileIdOrName) => {
        const list = Array.isArray(payload) ? payload : payload.annotations;
        const target =
          targetFileIdOrName ||
          (!Array.isArray(payload) ? payload.targetFile : undefined);
        handlePushAnnotations(list, false, target);
      },
      clearAnnotations: (targetFileIdOrName) => {
        const target =
          (targetFileIdOrName &&
            files.find(
              (f) => f.id === targetFileIdOrName || f.name === targetFileIdOrName
            )) ||
          activeFile;
        setExternalAnnsByFile((prev) => ({ ...prev, [target.id]: [] }));
      },
      getAnnotations: () => resolvedAnnotations,
      getCleanManuscript: () => extractCleanCopyText(activeFile.content).cleanText,
    };

    const onCustomEvent = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail) return;
      const list = Array.isArray(detail) ? detail : detail.annotations;
      if (Array.isArray(list)) {
        handlePushAnnotations(list, false, detail.targetFile);
      }
    };

    window.addEventListener('nvl:annotations', onCustomEvent);
    return () => {
      window.removeEventListener('nvl:annotations', onCustomEvent);
    };
  }, [activeFile, files, handlePushAnnotations, resolvedAnnotations]);

  const handleOpenPeekFromRoster = useCallback(
    (charName: string) => {
      setRosterOpen(false);
      setActivePeek({
        characterName: charName,
        originFileId: activeFile.id,
        anchor: null,
      });
    },
    [activeFile.id]
  );

  const handleJumpToPeekOccurrence = useCallback(
    (item: NvlCharacterContextItem) => {
      // 记录回退坐标（对齐轻阅 ⌃- 返回原处习惯）
      if (activePeek) {
        const originFile = files.find((f) => f.id === activePeek.originFileId);
        if (
          originFile &&
          (item.fileId !== activePeek.originFileId ||
            (typeof activePeek.originLine === 'number' &&
              Math.abs(item.lineNumber - activePeek.originLine) > 2))
        ) {
          setBackLocation({
            fileId: originFile.id,
            fileName: originFile.name,
            lineNumber: activePeek.originLine ?? 1,
            fromOffset: activePeek.originOffset ?? 0,
          });
        }
      }

      if (!peekDocked) {
        setActivePeek(null);
      }

      setActiveFileId(item.fileId);
      window.setTimeout(() => {
        triggerJump(item.from, item.lineNumber);
      }, 25);
    },
    [activePeek, files, peekDocked, triggerJump]
  );

  // 全局快捷键：⌘E 切换写作/阅读，⇧⌘E 切源码，⌃- 回退跳转原处，⌃⌘S 收起侧栏，⌘S 导出，⌘N 新建，以及监听 ⌘ 按住态
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Meta' || e.key === 'Control') {
        setIsCmdHeld(true);
      }

      // 轻阅同款回退位置快捷键：⌃ - (Ctrl + -)
      if (e.ctrlKey && !e.metaKey && e.key === '-') {
        if (backLocation) {
          e.preventDefault();
          handleReturnBackLocation();
          return;
        }
      }

      const isMod = e.metaKey || e.ctrlKey;
      if (!isMod) return;

      const key = e.key.toLowerCase();
      if (key === 'e') {
        e.preventDefault();
        if (e.shiftKey) {
          setMode((prev) => (prev === 'source' ? 'write' : 'source'));
        } else {
          setMode((prev) => (prev === 'write' ? 'read' : 'write'));
        }
      } else if (key === 'm' && e.shiftKey) {
        // 对齐轻阅 ⇧⌘M：一键切换诊断/批注波浪线显示或隐藏
        e.preventDefault();
        setAnnotationsVisible((prev) => {
          const next = !prev;
          showToast(next ? '已显示 AI 批注标线' : '已隐藏 AI 批注标线 (⇧⌘M)');
          return next;
        });
      } else if (key === 's' && e.ctrlKey && e.metaKey) {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      } else if (key === 's' && !e.ctrlKey) {
        e.preventDefault();
        handleDownloadNvl();
      } else if (key === 'n' && !e.shiftKey) {
        e.preventDefault();
        handleCreateNewChapter();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Meta' || e.key === 'Control' || (!e.metaKey && !e.ctrlKey)) {
        setIsCmdHeld(false);
      }
    };

    const onBlur = () => setIsCmdHeld(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    backLocation,
    handleCreateNewChapter,
    handleDownloadNvl,
    handleReturnBackLocation,
  ]);

  const handleStepCharacterOccurrence = useCallback(
    (charId: string, delta: 1 | -1) => {
      const target = parsedDoc.characters.find((c) => c.id === charId);
      if (!target || target.occurrences.length === 0) return;

      const prevIdx = occCursorMapRef.current.get(charId) ?? -1;
      const len = target.occurrences.length;
      const nextIdx =
        prevIdx === -1
          ? delta > 0
            ? 0
            : len - 1
          : (((prevIdx + delta) % len) + len) % len;

      occCursorMapRef.current.set(charId, nextIdx);
      const occ = target.occurrences[nextIdx];
      triggerJump(occ.from, occ.lineNumber);
    },
    [parsedDoc.characters, triggerJump]
  );

  const handleToggleSpotlight = useCallback((charId: string) => {
    setSpotlightCharId((prev) => (prev === charId ? null : charId));
  }, []);

  const handleIgnoreWord = useCallback(
    (word: string) => {
      const nextText = updateFrontmatterInText(activeFile.content, (fm) => {
        const nextChars = { ...fm.characters };
        delete nextChars[word];
        for (const [k, aliases] of Object.entries(nextChars)) {
          nextChars[k] = aliases.filter((a) => a !== word);
        }
        return {
          ...fm,
          characters: nextChars,
          ignore: Array.from(new Set([...fm.ignore, word])),
        };
      });
      if (spotlightCharId === `char-${word}`) {
        setSpotlightCharId(null);
      }
      updateActiveContent(nextText);
      showToast(`已将「${word}」排除出角色检测`);
    },
    [activeFile.content, showToast, spotlightCharId, updateActiveContent]
  );

  const handleRestoreIgnoredWord = useCallback(
    (word: string) => {
      const nextText = updateFrontmatterInText(activeFile.content, (fm) => ({
        ...fm,
        ignore: fm.ignore.filter((w) => w !== word),
      }));
      updateActiveContent(nextText);
      showToast(`已恢复「${word}」`);
    },
    [activeFile.content, showToast, updateActiveContent]
  );

  const handleMergeAlias = useCallback(
    (aliasCharName: string, targetMainName: string) => {
      const sourceChar = parsedDoc.characters.find(
        (c) => c.name === aliasCharName
      );
      const targetChar = parsedDoc.characters.find(
        (c) => c.name === targetMainName
      );
      const inheritedAliases = [
        ...(targetChar?.aliases ?? []),
        aliasCharName,
        ...(sourceChar?.aliases ?? []),
      ];

      const nextText = updateFrontmatterInText(activeFile.content, (fm) => {
        const nextChars = { ...fm.characters };
        delete nextChars[aliasCharName];
        const existing = nextChars[targetMainName] ?? [];
        nextChars[targetMainName] = Array.from(
          new Set([...existing, ...inheritedAliases])
        ).filter((a) => a !== targetMainName);
        return {
          ...fm,
          characters: nextChars,
        };
      });
      updateActiveContent(nextText);
      showToast(`已将「${aliasCharName}」归并至「${targetMainName}」`);
    },
    [activeFile.content, parsedDoc.characters, showToast, updateActiveContent]
  );

  const previewDots = parsedDoc.characters.slice(0, 4);

  return (
    <div
      className={`nvl-shell${highlightsEnabled ? '' : ' highlights-off'}${
        annotationsVisible ? '' : ' annotations-off'
      }${isCmdHeld ? ' is-cmd-held' : ''}`}
      data-novel-font={novelFont}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importLocalFiles(e.dataTransfer.files);
      }}
    >
      {/* 左侧边栏：章节文件树 + 实时卷章目录 */}
      <aside
        className={`nvl-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}`}
      >
        <div className="nvl-sidebar-header">
          <div className="nvl-brand">
            <span>小说手稿</span>
            <span className="nvl-badge-ext">.nvl</span>
          </div>
          <button
            className="nvl-icon-btn"
            onClick={handleCreateNewChapter}
            title="新建 .nvl 章节 (⌘N)"
          >
            + 新章
          </button>
        </div>

        <div className="nvl-sidebar-scroll">
          <div className="nvl-section-label">
            <span>章节手稿</span>
            <span>{files.length}</span>
          </div>

          {files.map((file) => {
            const isActive = file.id === activeFile.id;
            return (
              <button
                key={file.id}
                className={`nvl-tree-item${isActive ? ' is-active' : ''}`}
                onClick={() => {
                  setActiveFileId(file.id);
                  setSpotlightCharId(null);
                  setActiveAnnCard(null);
                  setScrolled(false);
                }}
              >
                <span className="nvl-tree-item-title">{file.name}</span>
              </button>
            );
          })}

          {parsedDoc.outline.length > 0 && (
            <>
              <div className="nvl-section-label" style={{ marginTop: 14 }}>
                <span>本章结构</span>
              </div>
              {parsedDoc.outline.map((item) => (
                <button
                  key={item.id}
                  className={`nvl-outline-item kind-${item.kind}`}
                  onClick={() => triggerJump(item.from, item.lineNumber)}
                >
                  {item.title}
                </button>
              ))}
            </>
          )}
        </div>

        <div className="nvl-sidebar-footer">
          <input
            ref={fileInputRef}
            type="file"
            accept=".nvl,.txt,.md"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              void importLocalFiles(e.target.files);
              e.currentTarget.value = '';
            }}
          />
          <button
            className="nvl-icon-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => fileInputRef.current?.click()}
            title="导入本地 .nvl 或 .txt 小说文件（也支持直接拖入窗口）"
          >
            导入文件
          </button>
          <button
            className="nvl-icon-btn"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={handleDownloadNvl}
            title="保存当前 .nvl 文件到本地 (⌘S)"
          >
            导出 .nvl
          </button>
        </div>

        <a
          className="nvl-peruse-card"
          href="https://peruse.cc/zh"
          target="_blank"
          rel="noopener noreferrer"
          title="前往轻阅 (Peruse) 官网下载 macOS / Windows 原生客户端"
        >
          <div className="nvl-peruse-card-top">
            <span className="nvl-peruse-card-brand">轻阅 Peruse</span>
            <span className="nvl-peruse-card-cta">官方桌面版 ↗</span>
          </div>
          <div className="nvl-peruse-card-desc">
            最佳轻型小说编辑器 · 整书跨章脉络与改稿时光机
          </div>
        </a>
      </aside>

      {/* 右侧主内容区 */}
      <main className="nvl-main">
        <header className={`nvl-topbar${scrolled ? ' is-scrolled' : ''}`}>
          <div className="nvl-topbar-left">
            <button
              className="nvl-icon-btn"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              title="显示或收起侧边栏 (⌃⌘S)"
              aria-label="切换侧边栏"
            >
              ☰
            </button>
            <span className="nvl-filename">{activeFile.name}</span>
            <span
              className="nvl-stats-meta"
              title={
                parsedDoc.stats.isEnglishDominant
                  ? `英文单词数 ${parsedDoc.stats.cleanCharCount.toLocaleString()} words（净字符 ${parsedDoc.stats.cleanCharWithPunctCount.toLocaleString()}） · ${parsedDoc.stats.paragraphCount} 段（不含卷章标题、// 暗注与元数据）`
                  : `有效字数 ${parsedDoc.stats.cleanCharCount.toLocaleString()}（含标点 ${parsedDoc.stats.cleanCharWithPunctCount.toLocaleString()}） · ${parsedDoc.stats.paragraphCount} 段（不含标点、卷章标题、// 暗注、头部元数据与空白符，对齐起点/番茄作家助手计字口径）`
              }
            >
              正文 {parsedDoc.stats.cleanCharCount.toLocaleString()}{' '}
              {parsedDoc.stats.isEnglishDominant ? '词' : '字'}
              {parsedDoc.stats.commentCount > 0
                ? ` · 暗注 ${parsedDoc.stats.commentCount} 处`
                : ''}
            </span>
            {backLocation && (
              <button
                className="nvl-back-pill"
                onClick={handleReturnBackLocation}
                title="返回跨章跳转前的写作位置 (⌃-)"
              >
                ← 返回 {backLocation.fileName.replace(/\.nvl$/i, '')}:L
                {backLocation.lineNumber}
              </button>
            )}
          </div>

          <div className="nvl-topbar-right">
            <button
              className="nvl-icon-btn"
              onClick={() => void handleCopyFullCleanManuscript()}
              title="一键复制剥离所有 // 暗注与元数据的净稿，直接粘贴至作家助手（在写作/阅读态下按 ⌘A + ⌘C 同样生效）"
            >
              复制净稿
            </button>

            <button
              className={`nvl-roster-trigger${annPanelOpen ? ' is-open' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setRosterOpen(false);
                setAnnPanelOpen((prev) => !prev);
              }}
              title="查看 AI 勘误、语句润色、剧情讨论批注及预留接入协议 (⇧⌘M 切换标线显示)"
            >
              {resolvedAnnotations.length > 0 && (
                <span
                  className="nvl-color-dot"
                  style={{
                    background: resolvedAnnotations.some(
                      (a) => a.kind === 'typo'
                    )
                      ? 'var(--danger)'
                      : 'var(--accent)',
                  }}
                />
              )}
              <span>批注 · {resolvedAnnotations.length}</span>
            </button>

            <button
              className={`nvl-roster-trigger${rosterOpen ? ' is-open' : ''}${
                spotlightCharId ? ' has-spotlight' : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setAnnPanelOpen(false);
                setRosterOpen((prev) => !prev);
              }}
              title="查看自动检测出的角色名录、合并别名或调整排印偏好"
            >
              {previewDots.length > 0 && (
                <span className="nvl-roster-dots">
                  {previewDots.map((c) => (
                    <span
                      key={c.id}
                      className="nvl-color-dot"
                      style={{
                        background:
                          theme === 'dark'
                            ? c.color.darkText
                            : c.color.lightText,
                      }}
                    />
                  ))}
                </span>
              )}
              <span>角色 · {parsedDoc.characters.length}</span>
            </button>

            <div className="nvl-mode-switch" title="快捷键 ⌘E 切换写作/阅读，⇧⌘E 切换源码">
              <button
                className={`nvl-mode-btn${mode === 'write' ? ' is-active' : ''}`}
                onClick={() => setMode('write')}
              >
                写作
              </button>
              <button
                className={`nvl-mode-btn${mode === 'read' ? ' is-active' : ''}`}
                onClick={() => setMode('read')}
              >
                阅读
              </button>
              <button
                className={`nvl-mode-btn${mode === 'source' ? ' is-active' : ''}`}
                onClick={() => setMode('source')}
              >
                源码
              </button>
            </div>

            {annPanelOpen && (
              <AnnotationPanel
                rawText={activeFile.content}
                annotations={resolvedAnnotations}
                annotationsVisible={annotationsVisible}
                selectedQuote={selectedQuote}
                onToggleVisible={() => setAnnotationsVisible((p) => !p)}
                onJumpToAnnotation={(ann) => {
                  setAnnPanelOpen(false);
                  triggerJump(ann.from, ann.lineNumber);
                }}
                onAcceptAnnotation={handleAcceptAnnotation}
                onDismissAnnotation={handleDismissAnnotation}
                onPushAnnotations={(list, replace) =>
                  handlePushAnnotations(list, replace)
                }
                onResetDemoAnnotations={() => {
                  setExternalAnnsByFile(
                    structuredClone(INITIAL_AI_ANNOTATIONS)
                  );
                  showToast('已恢复默认 AI 批注示例');
                }}
                onNotify={showToast}
              />
            )}

            {rosterOpen && (
              <CharacterPopover
                characters={parsedDoc.characters}
                ignoredWords={parsedDoc.frontmatter.ignore}
                spotlightCharId={spotlightCharId}
                highlightsEnabled={highlightsEnabled}
                novelFont={novelFont}
                theme={theme}
                onToggleSpotlight={handleToggleSpotlight}
                onStepOccurrence={handleStepCharacterOccurrence}
                onOpenCharacterPeek={handleOpenPeekFromRoster}
                onIgnoreWord={handleIgnoreWord}
                onRestoreIgnoredWord={handleRestoreIgnoredWord}
                onMergeAlias={handleMergeAlias}
                onToggleHighlights={() => setHighlightsEnabled((p) => !p)}
                onChangeNovelFont={setNovelFont}
                onChangeTheme={setTheme}
              />
            )}
          </div>
        </header>

        {mode === 'read' ? (
          <NvlReadingView
            document={parsedDoc}
            annotations={resolvedAnnotations}
            spotlightCharId={spotlightCharId}
            jumpRequest={jumpRequest}
            onToggleSpotlight={handleToggleSpotlight}
            onIgnoreCharacter={handleIgnoreWord}
            onStepCharacterOccurrence={handleStepCharacterOccurrence}
            onCmdClickCharacter={handleCmdClickCharacter}
            onClickAnnotation={(ann, anchor) => {
              setActivePeek(null);
              setActiveAnnCard({ annotation: ann, anchor });
            }}
            onDoubleClickLine={(lineNumber, fromOffset) => {
              setMode('write');
              window.setTimeout(() => triggerJump(fromOffset, lineNumber), 30);
            }}
            onCleanCopy={handleCleanCopyFeedback}
            onScrollTopChange={(top) => setScrolled(top > 4)}
          />
        ) : (
          <NvlLiveEditor
            docKey={activeFile.id}
            value={activeFile.content}
            mode={mode}
            spotlightCharId={spotlightCharId}
            externalAnnotations={activeExternalAnnotations}
            jumpRequest={jumpRequest}
            onChange={updateActiveContent}
            onCleanCopy={handleCleanCopyFeedback}
            onCmdClickCharacter={handleCmdClickCharacter}
            onClickAnnotation={(ann, anchor) => {
              setActivePeek(null);
              setActiveAnnCard({ annotation: ann, anchor });
            }}
            onSelectionQuoteChange={setSelectedQuote}
            onScrollTopChange={(top) => setScrolled(top > 4)}
          />
        )}

        {activeAnnCard && annotationsVisible && (
          <AnnotationFloatingCard
            annotation={activeAnnCard.annotation}
            anchor={activeAnnCard.anchor}
            onAccept={handleAcceptAnnotation}
            onDismiss={handleDismissAnnotation}
            onClose={() => setActiveAnnCard(null)}
          />
        )}

        {activePeek && peekReport && !peekDocked && (
          <CharacterReferencePeek
            report={peekReport}
            currentFileId={activeFile.id}
            initialFileId={activePeek.originFileId}
            initialFromOffset={activePeek.originOffset}
            anchor={activePeek.anchor}
            docked={false}
            onToggleDocked={() => setPeekDocked(true)}
            onJumpToOccurrence={handleJumpToPeekOccurrence}
            onClose={() => setActivePeek(null)}
          />
        )}

        {toastMsg && <div className="nvl-toast">{toastMsg}</div>}
      </main>

      {activePeek && peekReport && peekDocked && (
        <CharacterReferencePeek
          report={peekReport}
          currentFileId={activeFile.id}
          initialFileId={activePeek.originFileId}
          initialFromOffset={activePeek.originOffset}
          anchor={null}
          docked={true}
          onToggleDocked={() => setPeekDocked(false)}
          onJumpToOccurrence={handleJumpToPeekOccurrence}
          onClose={() => setActivePeek(null)}
        />
      )}
    </div>
  );
};
