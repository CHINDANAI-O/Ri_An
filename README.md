# Ri An (リアン)

เว็บทายคำศัพท์และประโยคภาษาญี่ปุ่นพร้อมคำแปลไทย ใช้งานบนโทรศัพท์ได้

**เล่นได้ที่ https://chindanai-o.github.io/Ri_An/**

- รอบละ 10 ข้อ: คำศัพท์ 5 ข้อ และประโยค 5 ข้อ แบบ 4 ตัวเลือก
- คำที่ใช้ในชีวิตประจำวัน ระดับ JLPT N5–N3 โดยประมาณ โจทย์แสดงเป็น Kanji
- เฉลยทันทีหลังตอบ: Romaji แยกพยางค์ (เช่น ta be ru) และคำแปล (ประโยคมีรูปสุภาพด้วย)
- Bookmark ไว้ทบทวนได้ (เก็บในเบราว์เซอร์เครื่องนั้น ไม่ sync ข้ามเครื่อง)
- ธีม Dark, Light และ Vintage
- เปิดครั้งแรกแล้วใช้แบบออฟไลน์ได้

ฟอนต์ [Anuphan](https://github.com/cadsondemak/Anuphan) ใช้ภายใต้ SIL Open Font License (`web/fonts/OFL.txt`)

## โครงสร้าง

| ที่อยู่ | หน้าที่ |
| --- | --- |
| `src/` | Rust: คลังคำ สุ่มโจทย์ ตรวจคำตอบ คิดคะแนน (คอมไพล์เป็น WebAssembly) |
| `data/` | คำศัพท์และประโยค (JSON) |
| `web/` | หน้าเว็บ HTML, CSS, JavaScript |
| `docs/` | ไฟล์ที่ build แล้ว ซึ่ง GitHub Pages ใช้แสดงเว็บ อย่าแก้ตรงนี้ |

## Build

ต้องมี Rust และ target `wasm32-unknown-unknown`

```powershell
rustup target add wasm32-unknown-unknown
./build.ps1
```

จากนั้น commit รวม `docs/` แล้ว push เว็บจะอัปเดตเอง

## เพิ่มคำศัพท์หรือประโยค

เพิ่มรายการใน `data/words.json` หรือ `data/sentences.json` แล้วรัน `build.ps1`

- `id` ต้องไม่ซ้ำ และห้ามเปลี่ยน `id` เดิม เพราะ Bookmark อ้างอิงจากค่านี้
- `romaji` เขียนติดกันตามปกติ เว็บแยกพยางค์ให้เอง ถ้า ん อยู่หน้าสระหรือ y ให้ใส่ `'` เช่น `kon'ya`
- `group` ใช้เลือกตัวหลอกที่คล้ายกัน เช่น `verb`, `adj`, `noun`
- `polite` และ `polite_romaji` ใส่เฉพาะประโยค
- `th` ต้องไม่ซ้ำกับรายการอื่น และไม่ควรมีความหมายใกล้กันมาก
