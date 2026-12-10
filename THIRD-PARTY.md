# Third-party material

## SQ Market font (src/fonts.js)
The Regular, Medium and Bold web fonts of SQ Market are taken from Square's open source portal repository,
https://github.com/square/square.github.io (folder `fonts/`), which is published under the Apache License 2.0
(Copyright 2021 Square Inc.). A copy of that licence is in `LICENSE-square-fonts.txt`.
The font files were only converted to base64 text so the Worker can serve them; they are otherwise unchanged.
The licence gives no rights to Square's names or trademarks.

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
