import { useSettings } from '../hooks/useSettings.js';
import Icon from '../components/Icon.js';
import type { IconName } from '../lib/octicons.js';
import { Segmented } from '../components/ui.js';

const APP_VERSION = '0.1.0';
const SOURCE_URL = 'https://github.com/homeles/github-network-explorer';

function Section({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: '1.75rem' }}>
      <h2 className="gx-section-title" style={{ display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
        <Icon name={icon} size={14} />
        {title}
      </h2>
      <div className="gx-box" style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-secondary)' }}>
        {children}
      </div>
    </section>
  );
}

function Setting({ name, description, children }: { name: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="gx-setting">
      <div style={{ minWidth: 0 }}>
        <div className="gx-setting-name">{name}</div>
        {description && <div className="gx-setting-desc">{description}</div>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings } = useSettings();

  return (
    <div style={{ height: '100%', overflow: 'auto', background: 'var(--bg-primary)', padding: '2rem 1.5rem' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.75rem' }}>
          <span className="gx-header-icon" style={{ width: 40, height: 40 }}>
            <Icon name="gear" size={20} />
          </span>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: 'var(--text-primary)' }}>Settings</h1>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Saved in this browser only.
            </p>
          </div>
        </header>

        <Section icon="paintbrush" title="Appearance">
          <Setting name="Theme" description="Visual style of the application">
            <span className="gx-label" data-tone="neutral" style={{ height: 28, padding: '0 0.75rem', cursor: 'not-allowed' }} title="More themes coming later">
              <span className="gx-swatch" style={{ background: 'linear-gradient(135deg, #0d1117 50%, #58a6ff 50%)', border: '1px solid var(--border-primary)' }} />
              GitGraph Obsidian
            </span>
          </Setting>
        </Section>

        <Section icon="git-commit" title="Graph">
          <Setting name="Default commits per page" description="Number of commits to load at once">
            <Segmented<25 | 50 | 100>
              label="Default commits per page"
              value={settings.defaultPageSize}
              onChange={(size) => updateSettings({ defaultPageSize: size })}
              options={[
                { value: 25, label: '25' },
                { value: 50, label: '50' },
                { value: 100, label: '100' },
              ]}
            />
          </Setting>
          <Setting name="Show merge commits" description="Display merge commits in the graph">
            <button
              type="button"
              role="switch"
              className="gx-switch"
              aria-label="Show merge commits"
              aria-checked={settings.showMergeCommits}
              onClick={() => updateSettings({ showMergeCommits: !settings.showMergeCommits })}
            />
          </Setting>
        </Section>

        <Section icon="info" title="About">
          <Setting name="Version">
            <span className="gx-chip" data-tone="neutral">v{APP_VERSION}</span>
          </Setting>
          <Setting name="Source">
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="gx-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontSize: 14 }}>
              <Icon name="mark-github" size={16} />
              homeles/github-network-explorer
              <Icon name="link-external" size={12} />
            </a>
          </Setting>
        </Section>
      </div>
    </div>
  );
}
