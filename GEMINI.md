# โปรเจกต์: ProSwitch Studio (App Presentation — Offline Dual-Screen Presentation Switcher)

> พื้นที่ทำงานพัฒนาต่อยอดของ **Chetphanu** (Duplicate จากต้นฉบับล่าสุด `25691212_2016_broadcast_switcher_presentation_studio.html` — **ห้ามแตะต้อง** `%USERPROFILE%\Desktop\โฟลเดอร์กลาง\Karn\App Presentation`)

---

## 1. โครงสร้างไฟล์มาตรฐาน
- `index.html` — แอปหลัก **ProSwitch Studio** (~1.19 MB / ~20,773 บรรทัด) เป็นระบบ Dual-Screen Presentation Switcher (Stage Cockpit + Projector Popup) พร้อม OBS-style Resizers, Live FX Deck, Chanting Teleprompter, Thai STT Captions, Voice Slide Suggest, Slideshow Mode, Collapsible Folder Tree View, Folder-Level Tags และ Offline QR Generator — **ทำงานแบบ Offline-first 100%** เปิดใช้งานได้ทันทีทั้งผ่าน `file://` และ Local Server
- `js/folder-tags.js` — โมดูล **V28: Folder-Level Tags & Synonyms** (~477 บรรทัด) สำหรับติดคำค้น/คำพ้องระดับโฟลเดอร์ (เก็บลง `state.folderMeta[path].tags` ใน `index.json` อัตโนมัติ, รับช่วงคำค้นจากโฟลเดอร์แม่สู่ลูก, เชื่อมเข้า `Ctrl+F`, Tree View และ `Voice Slide Suggest`)
- `js/vss-overlay.js` — โมดูล **V29: Voice Slide Suggest (VSS) Floating 5-Card Overlay & PWA WCO Support** (~590 บรรทัด) เปิดด้วย `Alt+V`, มืดจอพร้อมการ์ดเรืองแสงลอย 5 มุมห้าเหลี่ยม, แถบค้นหาอิสระด้านบน, โหมดเจาะดูภาพคล้าย/ใกล้เคียงก่อนเลือก และเว้นระยะแถบหัวหลบปุ่ม Windows ในโหมด PWA อัตโนมัติ
- `css/studio.css` — สไตล์เฉพาะของแอป ProSwitch Studio (~82 KB / ~2,470 บรรทัด: Core + Resizers + Folder Tree View + Freeform Slot + Visual Keyboard + V18–V29 + PWA WCO) แยกออกจาก `index.html` เพื่อความสะอาดและดูแลรักษาง่าย
- `css/tailwind.css` — สไตล์ Tailwind CSS v3.4 ที่คอมไพล์และย่อขนาดแล้ว (โหลดต่อจาก `css/studio.css` เพื่อรักษาลำดับ Override; คอมไพล์ใหม่ได้เมื่อเพิ่มคลาสด้วย `npm run build:css` จาก `src/tailwind.input.css` + `tailwind.config.js`)
- `css/fonts.css` + `assets/fonts/*.woff2` — ฟอนต์ Local 6 ตระกูล (`Bai Jamjuree`, `Charmonman`, `Inter`, `JetBrains Mono`, `Niramit`, `Sarabun`) รองรับภาษาไทย อังกฤษ และอักษรบาลีโรมัน (`latin-ext`) ทั้งหน้า Cockpit และหน้า Projector
- `manifest.webmanifest` + `sw.js` + `assets/icons/` — รองรับ **PWA (Progressive Web App)** เต็มรูปแบบ ติดตั้งเป็นแอปเดสก์ท็อปลง Windows Start Menu ได้จาก GitHub Pages พร้อม Service Worker แคช `index.html`, CSS, ไอคอน และฟอนต์ Local ทั้ง 82 ไฟล์ (Network-First สำหรับ HTML/CSS, Cache-First สำหรับฟอนต์/ไอคอน + อัปเดตอัตโนมัติ)
- โฟลเดอร์สื่อ (`รวมรูปภาพ/` ~620 MB) **ไม่เก็บใน Git** — ตัวแอปเชื่อมโฟลเดอร์สื่อผ่าน File System Access API (`showDirectoryPicker` / `webkitdirectory`) และเซฟสถานะพกพาใน `index.json` ในโฟลเดอร์สื่อนั้นเอง

---

## 2. แผนที่โค้ดใน `index.html` (อ่านก่อนแก้ทุกครั้ง!)
> **ข้อควรระวังสำคัญ:** ไฟล์นี้พัฒนาต่อยอดแบบ **Layered Hooks (V18 → V27)** ช่วงท้ายไฟล์มีการ Override / Hook ฟังก์ชันแกนกลางหลายจุด — **ก่อนแก้ฟังก์ชันช่วงต้นไฟล์ ให้ค้นหาชื่อฟังก์ชันนั้นในช่วง L8500–L20698 เสมอ** เพื่อไม่ให้การแก้ไขถูกทับหรือทำ Hook พัง *(เก็บกวาดโค้ดซ้ำตาย Group A และยุบ `getFilteredMediaItems` เหลือจุดเดียวเรียบร้อยแล้ว)*

| ช่วงบรรทัด | ส่วนประกอบหลัก |
| :--- | :--- |
| `L1–L21` | `<head>`, Local Offline Fonts (`css/fonts.css`), Custom Styles (`css/studio.css`) และ Compiled Tailwind (`css/tailwind.css`) |
| `L22–L1879` | HTML หลัก 3-Zone Cockpit (Top Control Bar, Left Folder Tree & Media Pool, Center Stage Monitor + Slideshow Deck + All-Slides Sorter, Right Control Deck) |
| `L1880–L9350` | Core JS Engine: Stupa/Canvas Render, Camera Controls (Calibrated 35–40m Hall Screen), Multi-Slot Layout, Folder Tree Helpers (`L2830+`), `getFilteredMediaItems` (`L4058`), Projector Window Template (`~L5565+`), Cue Navigation, OBS Panel Resizers |
| `L9351–L10850` | Global Watermarks, Multi-Keyword Search, **IndexedDB Batch Thumbnail Cache (WebP + Viewport Priority + LRU 4,000)**, **Parallel Single-Pass Folder Scanner**, **1-Click Instant Resume (S1–S8 + Subfolder)**, DaVinci-Style Keyboard Modal |
| `L10851–L12250` | V18 QoL: Scene Snapshots, Pro Video Control Deck, Offline WebAudio Soundboard, Stage Timer & Presenter Notes, Next Cue Preview & Reorder, Pinned Quick Assets |
| `L12251–L13500` | V19 Live FX Deck: 6-Tab Switcher, PPT Speaker Note/Hyperlinks, Large Next-Cue Box, 12 Real-time Video FX |
| `L13501–L15300` | V20 Broadcast FX & **V27 Folder Tree View**: 20 Animated Stamps, 3×3 Warp & Cutout Puppet, Per-Slot Vignette, 60fps FX Loop, 2-Tier Sort, **Collapsible File Explorer Tree View + Auto-Expand on Search + 2-Line Cards สำหรับแท็บ ใช้บ่อย/ล่าสุด/ติดดาว (`L14735+`)**, Slide History, 13 Broadcast Transitions |
| `L15301–L17083` | V21–V23 UX: Multi-Step History Popover (iPhone Grid), Auto-Sync Panels, Favorites Tab (`⭐ โปรด`), Non-Overlapping Reorder, Portable `index.json` Auto-Save |
| `L17084–L19250` | V24–V25 Suite: 9 YouTube Transitions + SFX, Chanting Teleprompter (Pali/Thai), Live Thai STT Captions + Green Screen + Dictionary, Voice Slide Suggest + Return-to-Anchor, Pure-JS Offline QR, Non-Destructive Slot Crop/Mask & **V25 Live Clean Mode (`Alt+L` + Cue Strip)** |
| `L19251–L20698` | **V26 Suite:** Slideshow Mode (Auto-Play + Manual Folder/Cue Deck, `Alt+S`), Expand/Collapse Left & Right Sidebar Modules (V26B, Persistent), Floating Live Monitor PiP (V26C, Free Viewport Drag) |

---

## 3. กติกาการพัฒนาเฉพาะโปรเจกต์นี้
- **แก้เฉพาะจุด ห้ามตัดย่อโค้ด:** ไฟล์มีขนาด > 20,000 บรรทัด ห้ามเขียนทับทั้งไฟล์หรือย่อด้วย `... existing code ...`
- **รอเทสก่อน Commit/Push (สำคัญ):** เมื่อพัฒนาฟีเจอร์และทดสอบเบื้องต้นเสร็จแล้ว **ให้ส่งให้ Chetphanu ทดสอบจริงและยืนยันก่อนทุกครั้ง แล้วจึงค่อย Commit & Push**
- **เวอร์ชันไฟล์:** ใช้ชื่อไฟล์คงที่ (`index.html`) และบันทึกจุดเซฟผ่าน Git Commit เสมอ
- **Offline-first Build:** แอปทำงานแบบ Offline-first 100% แล้ว หากมีการเพิ่มคลาส Tailwind ใหม่ใน `index.html` หรือ `js/` ให้รัน `npm.cmd run build:css` (หรือ `npm run build:css`) เพื่ออัปเดต `css/tailwind.css` ก่อน Commit เสมอ
- **แผนแยกไฟล์ (Modularization):** หากเริ่มเพิ่มฟีเจอร์ใหญ่หรือบำรุงรักษายาก ให้ทยอยแยก CSS และโมดูล V18–V24 ออกเป็น `css/` และ `js/` แยกไฟล์โดยคงการทำงานแบบเปิดใช้งาน Offline ได้สะดวก
- **ความสะอาดโฟลเดอร์:** ห้ามทิ้งไฟล์ชั่วคราว (`.py`, `.txt`, ไฟล์ debug) หรือไฟล์สื่อขนาดใหญ่ไว้ในโฟลเดอร์โปรเจกต์

---

## 4. บริบทงานจริง & แผนพัฒนาต่อยอด (Roadmap)
- **แก่นของโปรเจกต์ (Why & PPT Coexistence):**
  - เกิดจากปัญหาไฟล์ PowerPoint บวม/โหลดช้าเพราะภาพเยอะ — เป้าหมายหลักคือ **ค้นหาและดึงภาพ/วิดีโอจากโฟลเดอร์ในคอมขึ้นจอฉายสดให้ไวที่สุด** ประกอบการสอนสดของพระอาจารย์ (การใช้งานหลัก 90% คือแถบซ้าย โฟลเดอร์จริง + `Ctrl+F`; ส่วนคิวเป็น Playlist เสริม)
  - **ไม่ฝืนสร้าง PowerPoint Clone ทั้งหมด:** ยังใช้ PPT ทำสไลด์ตัวหนังสือ/แอนิเมชันตามปกติ แล้วใช้ปุ่ม **จับจอ PPT สด** ผสานกับสื่อภาพ/วิดีโอใน ProSwitch Studio
- **สถาปัตยกรรมไฟล์สื่อ (NAS + Local Mirror):**
  - ใช้ **NAS** เป็นศูนย์กลางเชื่อมคอมหลายเครื่องในวง LAN เดียวกัน โดยตั้งให้มี **สำเนาไฟล์ลงแต่ละเครื่อง (Local Mirror)** เพื่อรับประกันการทำงาน Offline นอกสถานที่หรือตอนไม่มี NAS ได้ 95%+ ควบคู่กับฐานข้อมูลพกพา `index.json`
- **แนวทางจัดโครงสร้างสื่อ 2 ชั้น (ไม่ให้รกตาแต่ค้นหาแม่น):**
  1. **ชั้นตาคนดู (โฟลเดอร์ + ชื่อไฟล์):** โฟลเดอร์แค่ 1–2 ชั้น ชื่อไฟล์สั้นคุ้นตา กวาดสายตาในแถบซ้ายรู้ทันที
  2. **ชั้นคอมค้น (`slideText` ใน `index.json`):** เก็บคำพ้อง คำที่พระอาจารย์ชอบเรียกปากเปล่า และข้อความที่อยู่ในภาพ เพื่อให้ `Ctrl+F` และระบบแนะนำสไลด์ด้วยเสียงค้นเจอได้แม้พิมพ์หรือพูดแค่ 1–2 คำสั้นๆ
- **เฟสถัดไปที่เตรียมทำต่อ (Next Phases):**
  1. **จัดทำโฟลเดอร์รวมสื่อกลาง (NAS + Local Mirror)** รวบรวมภาพ AI, ภาพถ่าย, วิดีโอแนวตั้ง/แนวนอน พร้อมติดคำค้นระดับโฟลเดอร์ (`js/folder-tags.js`) เก็บลง `index.json`
  2. **ทดสอบและปรับจูน `Voice Slide Suggest` (V24 + V28 Folder Tags):** ลองต่อไมค์สดกับโฟลเดอร์รวมสื่อ + ปรับพจนานุกรมศัพท์ธรรมะ-บาลี และความไวการจับคำ เพื่อเปลี่ยนสไลด์สดตามคำเทศน์ของพระอาจารย์ (เป้าหมายสูงสุดของงานสื่อ)
  3. **รีโครงสร้างโค้ดแบบทยอยแยก (Incremental Modularization):** แยก `css/studio.css`, `js/folder-tags.js`, ยุบ `getFilteredMediaItems` และเก็บกวาดโค้ดตาย Group A เรียบร้อยแล้ว — ขั้นถัดไปค่อยแยกโมดูล JS เพิ่มลง `js/` เฉพาะจุดที่จะเข้าไปอัปเกรดจริง
  4. *(Optional — ทำเมื่อมีคลังไฟล์ข้อความเยอะจริง)* **เครื่องมือดึง Text จาก `.pptx` / OCR ข้อความในภาพเข้า `index.json`**
