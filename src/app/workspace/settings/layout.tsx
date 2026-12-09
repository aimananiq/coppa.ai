import { SettingsNav } from "@/components/settings/settings-nav";

export default function SettingsLayout({ children }: LayoutProps<"/workspace/settings">) {
  return (
    <div className="flex min-h-full">
      {/* Left nav — 224px */}
      <aside className="w-56 shrink-0 border-r border-[var(--md-sys-color-outline-variant)] p-4 hidden sm:block">
        <SettingsNav />
      </aside>

      {/* Content area */}
      <main className="flex-1 overflow-y-auto p-6 min-w-0">
        {children}
      </main>
    </div>
  );
}
