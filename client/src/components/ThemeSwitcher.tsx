import { useState } from "react";
import { Palette } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";

export default function ThemeSwitcher({ user }: { user: { name: string; username: string | null; role: string } | null }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  if (!user) return null;

  return <div className="theme-switcher">
    <button className="theme-switcher-trigger" type="button" aria-label="Escolher tema" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <Palette size={18} />
    </button>
    {open && <div className="theme-switcher-panel" role="group" aria-label="Temas do site">
      <strong>Escolha um tema</strong>
      <button type="button" className={theme === "light" ? "selected" : ""} aria-pressed={theme === "light"} onClick={() => { setTheme("light"); setOpen(false); }}>Padrão atual</button>
      <button type="button" className={theme === "dark" ? "selected" : ""} aria-pressed={theme === "dark"} onClick={() => { setTheme("dark"); setOpen(false); }}>Preto, azul e laranja</button>
    </div>}
  </div>;
}
