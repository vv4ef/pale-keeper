"""Adds the home-screen icon tags to the deployed page. Run after copying a new build to public/index.html."""
import pathlib
page = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'index.html'
html = page.read_text(encoding='utf-8')
tags = '''<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#17122b">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="Pale Keeper">
'''
if 'rel="manifest"' not in html:
    marker = 'viewport-fit=cover">\n'
    assert html.count(marker) >= 1
    page.write_text(html.replace(marker, marker + tags, 1), encoding='utf-8')
