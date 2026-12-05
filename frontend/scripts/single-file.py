"""Fold the preview build into one HTML file that opens without a server."""
import base64, pathlib, re

out = pathlib.Path('dist-preview')
html = (out / 'index.html').read_text()
icon = 'data:image/svg+xml;base64,' + base64.b64encode((out / 'favicon.svg').read_bytes()).decode()
js, css = [], []

def take_js(m):
    js.append((out / m.group(1).lstrip('/')).read_text().replace('</script', '<\\/script'))
    return ''

def take_css(m):
    css.append((out / m.group(1).lstrip('/')).read_text())
    return ''

html = re.sub(r'<script type="module" crossorigin src="([^"]+)"></script>', take_js, html)
html = re.sub(r'<link rel="stylesheet" crossorigin href="([^"]+)">', take_css, html)
html = html.replace('</head>', '<style>' + ''.join(css) + '</style></head>')
head, tail = html.rsplit('</body>', 1)
html = head + '<script type="module">' + ''.join(js) + '</script></body>' + tail
(out / 'lysifi-preview.html').write_text(html.replace('/favicon.svg', icon))
