# ZeroLosses Studio

Compressor de vídeos de alta fidelidade visual e conversor universal ilimitado, rodando **100% localmente no navegador** (WebCodecs GPU + FFmpeg.wasm Multi-Thread com WORKERFS + PDF.js + pdf-lib + SheetJS + Mammoth + docx).

## Recursos Principais

- **Compressor de Vídeos (Motor Híbrido GPU + FFmpeg Multi-Thread)**
  - Leitura streaming via `BlobSource` / `WORKERFS` para vídeos gigantes (1 GB, 2 GB, 5 GB+) sem estourar memória.
  - Presets prontos: **10× Menor (ex.: 1 GB → 100 MB)**, **Visualmente Sem Perda**, **Tamanho Alvo em MB**, **Discord (10 MB)**, **WhatsApp (64 MB)** e **Remux Instantâneo Sem Perda Real (0%)**.
  - Suporte a codecs H.264, H.265/HEVC, VP9 e AV1, controle de resolução, FPS, áudio, corte (trim) e **comparador visual Antes vs Depois sincronizado**.
- **Conversor Universal em Lote (+350 combinações reais)**
  - **Vídeos**: MP4, MOV, MKV, WebM, AVI, WMV, FLV, M4V, MPEG, TS, M2TS, 3GP, OGV, VOB, MXF → MP4, WebM, MKV, MOV, AVI, TS, OGV, 3GP, FLV, GIF (paleta 2-pass HD), APNG, WebP animado, MP3, WAV, FLAC, M4A, OGG, OPUS, AIFF, PNG, JPG.
  - **PDF Studio**: PDF ↔ PNG, JPG, WebP, AVIF, BMP, TIFF, ICO (até 600 DPI), DOCX, TXT, Markdown, HTML, JSON + Juntar PDFs, Dividir/Extrair, Girar/Reordenar páginas e Comprimir PDF.
  - **Imagens Lossless**: PNG, JPG, WebP, AVIF, HEIC/HEIF, TIFF, SVG (até 4×), ICO multi-resolução, BMP, GIF, PDF e Base64 + comparador split-screen.
  - **Áudio Studio**: FLAC, WAV, AIFF (lossless), MP3 320k, M4A/AAC, OPUS, OGG, AC3 + normalização `-14 LUFS` e extração de vídeos.
  - **Documentos, Planilhas, Dados & Compactados**: DOCX, XLSX/XLS/ODS, CSV, TSV, MD, HTML, TXT, RTF, EPUB, JSON, YAML, XML, TOML, INI, ENV, SQL INSERT, ZIP, TAR, TAR.GZ e GZ.

## Desenvolvimento Local

```bash
npm install
npm run dev
```

## Build & Deploy (Vercel)

```bash
npm run build
```

O `vercel.json` configura os cabeçalhos `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Embedder-Policy: credentialless` para habilitar `SharedArrayBuffer` (FFmpeg Multi-Thread) automaticamente em produção.
