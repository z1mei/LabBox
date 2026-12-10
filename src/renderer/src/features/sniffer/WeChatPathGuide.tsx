import { HelpCircle } from 'lucide-react';

interface WeChatPathGuideProps {
  compact?: boolean;
}

export function WeChatPathGuide({ compact = false }: WeChatPathGuideProps) {
  return (
    <div
      style={{
        padding: compact ? '10px 12px' : '12px 14px',
        borderRadius: 12,
        background: '#eef4ff',
        border: '1px solid #c7dbff',
        fontSize: 12,
        lineHeight: 1.65,
        color: 'var(--md-sys-color-on-surface)'
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontWeight: 700,
          fontSize: 13,
          color: 'var(--md-sys-color-primary)',
          marginBottom: 6
        }}
      >
        <HelpCircle size={15} />
        多账号如何定位当前微信目录
      </div>

      <p
        style={{
          margin: '0 0 8px',
          color: 'var(--md-sys-color-on-surface-variant)'
        }}
      >
        同台电脑登录过多个微信时，会出现多个 <code>wxid_...</code> 文件夹，请从当前登录微信直接定位：
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 6 : 8 }}>
        <div>
          <div style={{ fontWeight: 700 }}>方法一（推荐）：从聊天文件定位</div>
          <ol style={{ margin: '2px 0 0', paddingLeft: 18 }}>
            <li>在微信中右键任意已下载文件 →「在文件夹中显示」。</li>
            <li>
              复制文件夹路径粘贴到下方，或选择对应的 <code>msg/file</code> 目录。
            </li>
          </ol>
        </div>

        <div>
          <div style={{ fontWeight: 700 }}>方法二：从微信设置进入</div>
          <ol style={{ margin: '2px 0 0', paddingLeft: 18 }}>
            <li>打开微信「≡」→ 设置 → 文件管理 → 点击「打开文件夹」。</li>
            <li>
              进入 <code>msg/file</code>（旧版 <code>FileStorage/File</code>），选择或粘贴该路径即可。
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
