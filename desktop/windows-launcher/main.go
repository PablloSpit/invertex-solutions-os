// InVertex Solutions para Windows (leve): abre o sistema em janela própria
// (Edge/Chrome em modo aplicativo), bolinha WhatsApp IA sobre os programas,
// ícone na bandeja e aviso de atualização. Sem coletar dados.
package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

//go:embed icon.ico
var iconICO []byte

const (
	systemURL  = "https://invertex-solutions-os.vercel.app/?app=desktop"
	panelURL   = "https://invertex-solutions-os.vercel.app/whatsapp-ia?app=desktop"
	versionURL = "https://invertex-solutions-os.vercel.app/api/app-version"
	version    = "1.4.0"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")

	procRegisterClassExW = user32.NewProc("RegisterClassExW")
	procCreateWindowExW  = user32.NewProc("CreateWindowExW")
	procDefWindowProcW   = user32.NewProc("DefWindowProcW")
	procGetMessageW      = user32.NewProc("GetMessageW")
	procTranslateMessage = user32.NewProc("TranslateMessage")
	procDispatchMessageW = user32.NewProc("DispatchMessageW")
	procShowWindow       = user32.NewProc("ShowWindow")
	procPostQuitMessage  = user32.NewProc("PostQuitMessage")
	procBeginPaint       = user32.NewProc("BeginPaint")
	procEndPaint         = user32.NewProc("EndPaint")
	procGetClientRect    = user32.NewProc("GetClientRect")
	procCreatePopupMenu  = user32.NewProc("CreatePopupMenu")
	procAppendMenuW      = user32.NewProc("AppendMenuW")
	procTrackPopupMenu   = user32.NewProc("TrackPopupMenu")
	procGetCursorPos     = user32.NewProc("GetCursorPos")
	procSetForeground    = user32.NewProc("SetForegroundWindow")
	procLoadImageW       = user32.NewProc("LoadImageW")
	procMessageBoxW      = user32.NewProc("MessageBoxW")
	procShellNotifyIconW = shell32.NewProc("Shell_NotifyIconW")
	procCreateSolidBrush = gdi32.NewProc("CreateSolidBrush")
	procSelectObject     = gdi32.NewProc("SelectObject")
	procEllipse          = gdi32.NewProc("Ellipse")
	procSetBkMode        = gdi32.NewProc("SetBkMode")
	procSetTextColor     = gdi32.NewProc("SetTextColor")
	procDrawTextW        = user32.NewProc("DrawTextW")
	procGetModuleHandleW = kernel32.NewProc("GetModuleHandleW")
)

const (
	wsPopup        = 0x80000000
	wsExTopmost    = 0x00000008
	wsExToolWindow = 0x00000080
	wsExLayered    = 0x00080000
	wmPaint        = 0x000F
	wmDestroy      = 0x0002
	wmLButtonDown  = 0x0201
	wmLButtonUp    = 0x0202
	wmMouseMove    = 0x0200
	wmRButtonUp    = 0x0205
	wmCommand      = 0x0111
	wmUser         = 0x0400
	nimAdd         = 0x00000000
	nimDelete      = 0x00000002
	nifMessage     = 0x00000001
	nifIcon        = 0x00000002
	nifTip         = 0x00000004
	imageIcon      = 1
	lrLoadFromFile = 0x00000010
	mfString       = 0x00000000
	mfSeparator    = 0x00000800
	tpmReturnCmd   = 0x00000100
	swShow         = 5
)

type wndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}
type msg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      struct{ X, Y int32 }
}
type rect struct{ Left, Top, Right, Bottom int32 }
type paintStruct struct {
	Hdc         uintptr
	Erase       int32
	RcPaint     rect
	Restore     int32
	IncUpdate   int32
	RgbReserved [32]byte
}
type notifyIconData struct {
	Size            uint32
	Hwnd            uintptr
	ID              uint32
	Flags           uint32
	CallbackMessage uint32
	Icon            uintptr
	Tip             [128]uint16
}

var (
	hwndBubble uintptr
	nid        notifyIconData
	dragging   bool
	dragMoved  bool
	lastX      int32
	lastY      int32
)

func utf16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func browserPath() string {
	candidates := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Google", "Chrome", "Application", "chrome.exe"),
	}
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return ""
}

func openApp(url string, width, height int) {
	profile := filepath.Join(os.Getenv("LocalAppData"), "InVertex", "perfil")
	_ = os.MkdirAll(profile, 0o755)
	browser := browserPath()
	if browser == "" {
		_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		return
	}
	args := []string{
		"--app=" + url,
		"--user-data-dir=" + profile,
		fmt.Sprintf("--window-size=%d,%d", width, height),
		"--no-first-run",
	}
	_ = exec.Command(browser, args...).Start()
}

func checkUpdate() {
	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Get(versionURL)
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var data struct {
		Desktop struct {
			Version string `json:"version"`
		} `json:"desktop"`
	}
	if json.NewDecoder(resp.Body).Decode(&data) != nil {
		return
	}
	if data.Desktop.Version != "" && data.Desktop.Version != version {
		text := utf16("Nova versão do InVertex para Windows: " + data.Desktop.Version + "\nClique em OK para baixar a atualização.")
		title := utf16("InVertex Solutions — Atualizar")
		r, _, _ := procMessageBoxW.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x00000001)
		if r == 1 {
			openApp("https://invertex-solutions-os.vercel.app/downloads/invertex-windows.exe", 900, 700)
		}
	}
}

func showMenu() {
	menu, _, _ := procCreatePopupMenu.Call()
	procAppendMenuW.Call(menu, mfString, 1, uintptr(unsafe.Pointer(utf16("Abrir InVertex"))))
	procAppendMenuW.Call(menu, mfString, 2, uintptr(unsafe.Pointer(utf16("WhatsApp IA — conversas"))))
	procAppendMenuW.Call(menu, mfString, 3, uintptr(unsafe.Pointer(utf16("Verificar atualização"))))
	procAppendMenuW.Call(menu, mfSeparator, 0, 0)
	procAppendMenuW.Call(menu, mfString, 4, uintptr(unsafe.Pointer(utf16("Sair"))))
	var pt struct{ X, Y int32 }
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	procSetForeground.Call(hwndBubble)
	cmd, _, _ := procTrackPopupMenu.Call(menu, tpmReturnCmd, uintptr(pt.X), uintptr(pt.Y), 0, hwndBubble, 0)
	switch cmd {
	case 1:
		openApp(systemURL, 1280, 820)
	case 2:
		openApp(panelURL, 460, 680)
	case 3:
		go checkUpdate()
	case 4:
		procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
		procPostQuitMessage.Call(0)
	}
}

func wndProc(hwnd uintptr, message uint32, wParam, lParam uintptr) uintptr {
	switch message {
	case wmPaint:
		var ps paintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		var rc rect
		procGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&rc)))
		brush, _, _ := procCreateSolidBrush.Call(0x0059CE25) // verde WhatsApp (BGR)
		procSelectObject.Call(hdc, brush)
		procEllipse.Call(hdc, 2, 2, uintptr(rc.Right-2), uintptr(rc.Bottom-2))
		procSetBkMode.Call(hdc, 1)
		procSetTextColor.Call(hdc, 0x00FFFFFF)
		procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(utf16("IA"))), ^uintptr(0),
			uintptr(unsafe.Pointer(&rc)), 0x00000025) // center|vcenter|singleline
		procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		return 0
	case wmLButtonDown:
		dragging = true
		dragMoved = false
		lastX = int32(lParam & 0xffff)
		lastY = int32((lParam >> 16) & 0xffff)
		return 0
	case wmMouseMove:
		if dragging {
			x := int32(lParam & 0xffff)
			y := int32((lParam >> 16) & 0xffff)
			if x-lastX > 4 || lastX-x > 4 || y-lastY > 4 || lastY-y > 4 {
				dragMoved = true
				// Arrastar a bolinha pela tela.
				user32.NewProc("ReleaseCapture").Call()
				user32.NewProc("SendMessageW").Call(hwnd, 0x00A1, 2, 0)
				dragging = false
			}
		}
		return 0
	case wmLButtonUp:
		if dragging && !dragMoved {
			openApp(panelURL, 460, 680)
		}
		dragging = false
		return 0
	case wmRButtonUp:
		showMenu()
		return 0
	case wmUser + 1: // clique no ícone da bandeja
		if lParam == wmLButtonUp {
			openApp(panelURL, 460, 680)
		} else if lParam == wmRButtonUp {
			showMenu()
		}
		return 0
	case wmDestroy:
		procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
		procPostQuitMessage.Call(0)
		return 0
	}
	r, _, _ := procDefWindowProcW.Call(hwnd, uintptr(message), wParam, lParam)
	return r
}


// Instalação: ao abrir o .exe baixado, instala em %LocalAppData%\InVertex,
// cria atalhos na Área de Trabalho e no Menu Iniciar com a logo, e abre a
// cópia instalada. Sem administrador.
func selfInstall() bool {
	exe, err := os.Executable(); if err != nil { return false }
	dir := filepath.Join(os.Getenv("LocalAppData"), "InVertex")
	target := filepath.Join(dir, "InVertex.exe")
	if strings.EqualFold(filepath.Clean(exe), filepath.Clean(target)) { return false }
	if err := os.MkdirAll(dir, 0o755); err != nil { return false }
	data, err := os.ReadFile(exe); if err != nil { return false }
	if err := os.WriteFile(target, data, 0o755); err != nil { return false }
	iconPath := filepath.Join(dir, "invertex.ico"); _ = os.WriteFile(iconPath, iconICO, 0o644)
	desktop := filepath.Join(os.Getenv("USERPROFILE"), "Desktop")
	start := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs")
	for _, lnk := range []string{filepath.Join(desktop, "InVertex Solutions.lnk"), filepath.Join(start, "InVertex Solutions.lnk")} {
		ps := fmt.Sprintf("$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%s');$s.TargetPath='%s';$s.IconLocation='%s';$s.WorkingDirectory='%s';$s.Save()", lnk, target, iconPath, dir)
		_ = exec.Command("powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps).Run()
	}
	_ = exec.Command(target, os.Args[1:]...).Start()
	return true
}

func main() {
	if selfInstall() { return }
	// Atalho: --sistema abre direto o sistema completo.
	if len(os.Args) > 1 && strings.Contains(os.Args[1], "sistema") {
		openApp(systemURL, 1280, 820)
	}
	instance, _, _ := procGetModuleHandleW.Call(0)
	className := utf16("InVertexBolinha")
	wc := wndClassEx{
		Size:      uint32(unsafe.Sizeof(wndClassEx{})),
		WndProc:   syscall.NewCallback(wndProc),
		Instance:  instance,
		ClassName: className,
	}
	procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	// Bolinha no canto inferior direito.
	screenW, _, _ := user32.NewProc("GetSystemMetrics").Call(0)
	screenH, _, _ := user32.NewProc("GetSystemMetrics").Call(1)
	hwnd, _, _ := procCreateWindowExW.Call(
		wsExTopmost|wsExToolWindow, uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(utf16("WhatsApp IA"))), wsPopup,
		screenW-96, screenH-160, 64, 64, 0, 0, instance, 0)
	hwndBubble = hwnd
	procShowWindow.Call(hwnd, swShow)

	// Ícone na bandeja com a logo oficial.
	iconPath := filepath.Join(os.TempDir(), "invertex-icon.ico")
	_ = os.WriteFile(iconPath, iconICO, 0o644)
	icon, _, _ := procLoadImageW.Call(0, uintptr(unsafe.Pointer(utf16(iconPath))),
		imageIcon, 32, 32, lrLoadFromFile)
	nid = notifyIconData{
		Size: uint32(unsafe.Sizeof(notifyIconData{})), Hwnd: hwnd, ID: 1,
		Flags: nifMessage | nifIcon | nifTip, CallbackMessage: wmUser + 1, Icon: icon,
	}
	copy(nid.Tip[:], syscall.StringToUTF16("InVertex — WhatsApp IA"))
	procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))

	openApp(systemURL, 1280, 820)
	go checkUpdate()

	var m msg
	for {
		r, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}
