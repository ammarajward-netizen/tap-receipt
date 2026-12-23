# Third-party material

## Fonts
The public version contains **no font files**: `src/fonts.js` is an empty placeholder, and the "Square-style" font choice falls back to Inter (if the device has it) or the device's own font.
Earlier versions bundled Square's "SQ Market" font. Its files name their owner as ARS Type (Angus R. Shamal, all rights reserved) and point to their own licence terms,
so the Apache licence of Square's website repository could not be relied on for them. A private copy of `src/fonts.js` with the real font stays with the owner only.

## DM Sans (embedded in src/admin.html)
The admin panel uses **DM Sans** (SIL Open Font License 1.1, https://github.com/googlefonts/dm-fonts), embedded as a web font so nothing is fetched from outside. The licence text: https://openfontlicense.org/open-font-license-official-text/

## html2canvas 1.4.1 (src/html2canvas.js, served at /vendor/html2canvas.min.js)
Used only when someone taps "Save image" on a receipt. Unchanged file from https://github.com/niklasvh/html2canvas
(SHA-256 `e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb`), stored as base64 so the shop serves it itself and contacts no outside site.
The file carries its own notices at the top, including parts under the 0BSD licence (Microsoft tslib).

MIT License. Copyright (c) 2022 Niklas von Hertzen.
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files
(the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
