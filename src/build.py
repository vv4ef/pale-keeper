"""Builds the single offline file from the sources in this folder. Needs only Python 3.

    python3 src/build.py                 writes public/index.html, with the home-screen tags
    python3 src/build.py --out FILE      writes a plain copy to FILE instead
"""
import base64, pathlib, subprocess, sys

SRC = pathlib.Path(__file__).resolve().parent
VENDOR = SRC / 'vendor'
read = lambda p: p.read_text(encoding='utf-8')

def fill(text, marker, value):
    assert text.count(marker) == 1, marker
    return text.replace(marker, value)

def build():
    licence = read(VENDOR / 'fredoka.LICENSE').strip()
    assert '*/' not in licence
    faces = ''.join(
        "@font-face{font-family:'Fredoka';font-style:normal;font-weight:%d;src:url(data:font/woff2;base64,%s) format('woff2')}\n"
        % (w, base64.b64encode((VENDOR / f'fredoka-latin-{w}-normal.woff2').read_bytes()).decode())
        for w in (500, 600, 700))
    lib = read(VENDOR / 'three.bundle.js')
    assert '</script' not in lib
    page = read(SRC / 'shell.html')
    page = fill(page, '<script type="module">',
                '<script>\n/* three.js 0.180.0, bundled so the game runs offline.\n'
                + read(VENDOR / 'three.LICENSE').strip() + '\n*/\n' + lib + '</script>\n<script type="module">')
    page = fill(page, '//GAME\n', read(SRC / 'game.js'))
    page = fill(page, '/*STYLES*/\n', '/* Fredoka\n' + licence + '\n*/\n' + faces + '\n' + read(SRC / 'styles.css'))
    end = page.index('</style>') + len('</style>')
    return ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
            '<style>body{margin:0}</style>\n' + page[:end] + '\n</head>\n<body>' + page[end:] + '</body>\n</html>\n')

if __name__ == '__main__':
    public = SRC.parent / 'public' / 'index.html'
    out = pathlib.Path(sys.argv[2]) if sys.argv[1:2] == ['--out'] else public
    out.write_text(build(), encoding='utf-8')
    if out == public:
        subprocess.run([sys.executable, '-I', str(SRC / 'add_icons.py')], check=True)
    print(out, out.stat().st_size, 'bytes')
