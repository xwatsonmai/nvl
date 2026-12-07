import React, { useState } from 'react';
import type { NvlCharacter } from '../nvl-core/index.ts';

interface CharacterPopoverProps {
  characters: NvlCharacter[];
  ignoredWords: string[];
  spotlightCharId: string | null;
  highlightsEnabled: boolean;
  novelFont: 'serif' | 'sans';
  theme: 'light' | 'dark';
  onToggleSpotlight: (charId: string) => void;
  onStepOccurrence: (charId: string, delta: 1 | -1) => void;
  onOpenCharacterPeek: (charName: string) => void;
  onIgnoreWord: (word: string) => void;
  onRestoreIgnoredWord: (word: string) => void;
  onMergeAlias: (aliasCharName: string, targetMainName: string) => void;
  onToggleHighlights: () => void;
  onChangeNovelFont: (font: 'serif' | 'sans') => void;
  onChangeTheme: (theme: 'light' | 'dark') => void;
}

export const CharacterPopover: React.FC<CharacterPopoverProps> = ({
  characters,
  ignoredWords,
  spotlightCharId,
  highlightsEnabled,
  novelFont,
  theme,
  onToggleSpotlight,
  onStepOccurrence,
  onOpenCharacterPeek,
  onIgnoreWord,
  onRestoreIgnoredWord,
  onMergeAlias,
  onToggleHighlights,
  onChangeNovelFont,
  onChangeTheme,
}) => {
  const [mergingCharName, setMergingCharName] = useState<string | null>(null);

  return (
    <div className="nvl-popover" onClick={(e) => e.stopPropagation()}>
      <div className="nvl-popover-header">
        <div>
          <div className="nvl-popover-title">
            角色自动检测名录 ({characters.length})
          </div>
          <div className="nvl-popover-sub">
            点按角色可开启全文聚光，或前后定位出场段落
          </div>
        </div>
        {spotlightCharId && (
          <button
            className="nvl-mini-btn"
            onClick={() => onToggleSpotlight(spotlightCharId)}
          >
            退出聚光
          </button>
        )}
      </div>

      <div className="nvl-popover-body">
        {characters.length === 0 ? (
          <div
            style={{
              padding: '20px 10px',
              textAlign: 'center',
              fontSize: 12,
              color: 'var(--text-3)',
            }}
          >
            暂未在正文中检测到角色对话或叙事动作
          </div>
        ) : (
          characters.map((char) => {
            const isSpotlight = spotlightCharId === char.id;
            const dotColor =
              theme === 'dark' ? char.color.darkText : char.color.lightText;
            const otherTargets = characters.filter((c) => c.id !== char.id);

            return (
              <div
                key={char.id}
                className={`nvl-char-row${isSpotlight ? ' is-spotlight' : ''}`}
              >
                <div className="nvl-char-row-main">
                  <div
                    className="nvl-char-name-group"
                    onClick={() => onToggleSpotlight(char.id)}
                    title="点击切换该角色聚光高亮"
                  >
                    <span
                      className="nvl-color-dot"
                      style={{ background: dotColor }}
                    />
                    <span className="nvl-char-name">{char.name}</span>
                    <span className="nvl-char-count">{char.count} 次</span>
                  </div>

                  <div className="nvl-char-actions">
                    <button
                      className="nvl-mini-btn"
                      onClick={() => onStepOccurrence(char.id, -1)}
                      title="跳到上一处出场"
                    >
                      ↑
                    </button>
                    <button
                      className="nvl-mini-btn"
                      onClick={() => onStepOccurrence(char.id, 1)}
                      title="跳到下一处出场"
                    >
                      ↓
                    </button>
                    <button
                      className="nvl-mini-btn"
                      onClick={() => onOpenCharacterPeek(char.name)}
                      title="查看该角色在所有章节的出场脉络与前后文 (正文中可 ⌘+左键点击角色)"
                    >
                      脉络
                    </button>
                    {otherTargets.length > 0 && (
                      <button
                        className="nvl-mini-btn"
                        onClick={() =>
                          setMergingCharName(
                            mergingCharName === char.name ? null : char.name
                          )
                        }
                        title="作为别名归并到其他主角色名下"
                      >
                        归并
                      </button>
                    )}
                    <button
                      className="nvl-mini-btn danger"
                      onClick={() => onIgnoreWord(char.name)}
                      title="误判纠偏：将此词移入排除列表"
                    >
                      ×
                    </button>
                  </div>
                </div>

                {char.aliases.length > 0 && (
                  <div className="nvl-char-aliases">
                    <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                      同色归并：
                    </span>
                    {char.aliases.map((alias) => (
                      <span key={alias} className="nvl-alias-pill">
                        {alias}
                      </span>
                    ))}
                  </div>
                )}

                {mergingCharName === char.name && (
                  <div className="nvl-char-aliases" style={{ marginTop: 2 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                      设为谁的别名：
                    </span>
                    <select
                      className="nvl-merge-select"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onMergeAlias(char.name, e.target.value);
                          setMergingCharName(null);
                        }
                      }}
                    >
                      <option value="" disabled>
                        选择主角色…
                      </option>
                      {otherTargets.map((t) => (
                        <option key={t.id} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            );
          })
        )}

        {ignoredWords.length > 0 && (
          <div className="nvl-ignored-section">
            <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
              已排除非角色词（点击可恢复）：
            </div>
            <div className="nvl-ignored-tags">
              {ignoredWords.map((word) => (
                <button
                  key={word}
                  className="nvl-ignored-chip"
                  onClick={() => onRestoreIgnoredWord(word)}
                >
                  {word} ↺
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="nvl-popover-footer">
        <div className="nvl-pref-row">
          <span>正文字体</span>
          <div className="nvl-mode-switch">
            <button
              className={`nvl-mode-btn${novelFont === 'serif' ? ' is-active' : ''}`}
              onClick={() => onChangeNovelFont('serif')}
            >
              书卷宋
            </button>
            <button
              className={`nvl-mode-btn${novelFont === 'sans' ? ' is-active' : ''}`}
              onClick={() => onChangeNovelFont('sans')}
            >
              现代黑
            </button>
          </div>
        </div>

        <div className="nvl-pref-row">
          <span>角色自动着色</span>
          <div className="nvl-mode-switch">
            <button
              className={`nvl-mode-btn${highlightsEnabled ? ' is-active' : ''}`}
              onClick={() => !highlightsEnabled && onToggleHighlights()}
            >
              开启
            </button>
            <button
              className={`nvl-mode-btn${!highlightsEnabled ? ' is-active' : ''}`}
              onClick={() => highlightsEnabled && onToggleHighlights()}
            >
              关闭
            </button>
          </div>
        </div>

        <div className="nvl-pref-row">
          <span>纸张主题</span>
          <div className="nvl-mode-switch">
            <button
              className={`nvl-mode-btn${theme === 'light' ? ' is-active' : ''}`}
              onClick={() => onChangeTheme('light')}
            >
              晨雾纸
            </button>
            <button
              className={`nvl-mode-btn${theme === 'dark' ? ' is-active' : ''}`}
              onClick={() => onChangeTheme('dark')}
            >
              沉静石墨
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
