# Nexus Task Manager (PC Desktop App)

A minimalist, high-focus productivity & task manager desktop application built with **Electron**, **React**, **TypeScript**, and **Tailwind CSS**.

Featuring a **3-column collapsible morphic canvas** crafted precisely around your wireframe specification:
- **Left Panel (`<` toggle)**: Hierarchical Lists & subtask branch tree.
- **Center Focus Panel**: Rounded morphic task stream with circular checkboxes `( )` and a dedicated bottom Quick-Add bar.
- **Right Panel (`>` toggle)**: Detailed Notes / Descriptions inspector with interactive subtask checklist, markdown notes, tags, and deadline picker.

---

## 🎨 Design System
- **Bold & Clean Typography**: Plus Jakarta Sans with heavy weights, clean contrast, and monospaced badges.
- **Minimalist Morphism**: Frosted glass panels (`backdrop-blur-md`), subtle translucent borders (`border-white/10`), soft inset shadows, and glowing accent indicators.
- **Collapsible Layout**: Quickly fold either panel using the `<` and `>` buttons (or keyboard shortcuts) to maximize focus space.

---

## 🚀 How to Run

### Option 1: Double-Click (Easiest)
- Double click **`launch.bat`** in the project folder to open the desktop application.
- Or double click **`launch-dev.bat`** if you want live hot-reloading development mode.

### Option 2: Command Line (PowerShell / Terminal)
```bash
# Launch desktop app (Production window)
npm run electron

# Or launch with live-reload (Vite + Electron window)
npm run electron:dev

# Or preview in web browser
npm run dev
```

---

## ⌨️ Keyboard Shortcuts
- `[` : Toggle Left Lists Panel
- `]` : Toggle Right Notes / Descriptions Panel
- `Enter` : Add new task in Quick-Add bar
- `Ctrl + N` : Focus Quick-Add input bar

---

## 💾 Local Persistence & Backup
- All tasks, subtasks, notes, and categories are saved locally on your PC.
- **Backup Export / Import**: Use the download & upload icons in the top bar to export a JSON backup or restore anytime.
