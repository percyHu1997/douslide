"""Notify IndexNow after the public Pages build is live."""
import json
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree
site = 'https://percyhu1997.github.io/douslide/'
docs = Path(__file__).resolve().parents[1] / 'docs'
keyfile, = docs.glob('????????????????????????????????.txt')
key = keyfile.stem
urls = [n.text for n in ElementTree.parse(docs/'sitemap.xml').iterfind('.//{*}loc')]
assert all(u.startswith(site) for u in urls)
with urlopen(site + keyfile.name, timeout=20) as response:
    assert response.read().decode().strip() == key
payload = dict(host='percyhu1997.github.io', key=key, keyLocation=site+keyfile.name, urlList=urls)
request = Request('https://api.indexnow.org/indexnow', data=json.dumps(payload).encode(),
                  headers={'Content-Type': 'application/json; charset=utf-8'})
with urlopen(request, timeout=25) as response:
    print(response.status, len(urls), 'URLs', response.read(150))
