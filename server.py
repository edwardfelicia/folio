"""Loopback-only PDF renderer. No user data is written to disk."""
import base64
import datetime as dt
import io
import json
import re
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pypdfium2 as pdfium
from pypdf import PdfReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase.pdfmetrics import stringWidth

ROOT = Path(__file__).parent
EXAMPLE = json.loads((ROOT / 'example.json').read_text(encoding='utf8'))
HOST = '127.0.0.1:8746'
PUBLIC = {'index.html':'text/html', 'app.js':'text/javascript',
          'source-review.js':'text/javascript', 'ats-review.js':'text/javascript',
          'folio-layout-v051.js':'text/javascript', 'folio-master-parser-v051.js':'text/javascript', 'folio-posting-v051.js':'text/javascript',
          'folio-browser-renderer.js':'text/javascript', 'folio-drive.js':'text/javascript', 'folio-tracker.js':'text/javascript', 'folio-workflow.js':'text/javascript',
          'folio-import.js':'text/javascript', 'folio-diagnostics.js':'text/javascript',
          'style.css':'text/css', 'example.json':'application/json'}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def clean(s):
    check(isinstance(s, str) and s.strip(), 'Complete all public profile fields.')
    s = ' '.join(s.split())
    check(len(s) <= 1600, 'Shorten a profile field to under 1,600 characters.')
    check(not re.search(r'—|(?:\+?\d[\s().-]*){9,}|@example\.invalid', s),
          'Remove phone numbers, em dashes or invalid contact details.')
    check(all(32 <= ord(c) <= 255 for c in s.translate(str.maketrans("’‘“”–", "''\"\"-"))),
          'Unsupported character in the profile. Use Latin text and simple punctuation.')
    return s


def month(value):
    check(re.fullmatch(r'[A-Z][a-z]{2} \d{4}', value), 'Use Mon YYYY dates.')
    return dt.datetime.strptime(value, '%b %Y')


def filename(job, demo):
    def slug(s):
        return re.sub('[^A-Za-z0-9]+', '_', s).strip('_')[:55]
    employer = job.get('employer','').strip()
    if employer.lower() in ('unnamed','unknown','n/a','confidential','none'):
        employer = ''
    role = slug(job['title'])
    check(role and job['posting'].strip(), 'Add a job title and posting.')
    date = dt.date.fromisoformat(job['date']).isoformat()
    return '_'.join(filter(bool, ['Sample' if demo else 'Candidate',
                                  'Resume', slug(employer), role, date])) + '.pdf'


def layout(profile, selected):
    # Each group stays together. Balance the pages at a role or section break.
    groups = []
    used = set()
    def group():
        groups.append([])
    def add(value, size=11, bold=False, space=5, indent=0, color='#203349', hanging=0):
        font = 'Helvetica-Bold' if bold else 'Helvetica'
        lines = []
        for word in clean(value).split():
            current_line = len(lines) - 1
            current_indent = indent + (hanging if current_line > 0 else 0)
            if lines and stringWidth(lines[-1]+' '+word, font, size) <= 512-current_indent:
                lines[-1] += ' '+word
            else:
                next_indent = indent + (hanging if lines else 0)
                check(stringWidth(word, font, size) <= 512-next_indent,
                      'Shorten a long word or link.')
                lines.append(word)
        for i, line in enumerate(lines):
            left = indent + (hanging if i else 0)
            groups[-1].append((line, font, size, left, color,
                               size*1.36 + (space if i == len(lines)-1 else 0)))
    def section(name):
        add(name, 14, True, 6, color='#006b60')
    group()
    add(profile['name'], 24, True, 2)
    add(profile['headline'], 14, True, 3, color='#006b60')
    check(re.search(r'\S+@\S+\.\S+',profile['contact']), 'Include a verified email.')
    add('Philippines | '+profile['contact'], 10, space=15)
    section('Summary')
    add(profile['summary'],space=14)
    roles = profile['roles']
    check(roles and set(selected)=={r['id'] for r in roles}, 'Check role IDs.')
    previous = dt.datetime.max
    for i, r in enumerate(roles):
        start = month(r['start'])
        end = dt.datetime.max if r['end']=='Present' else month(r['end'])
        check(start <= end and start <= previous, 'Check dates and put newest roles first.')
        previous = start
        check(r['id'] and r['id'] not in used, 'Duplicate or missing role ID.')
        used.add(r['id'])
        items = {}
        for b in r['bullets']:
            check(b['id'] and b['id'] not in used, 'Duplicate or missing bullet ID.')
            used.add(b['id'])
            if b['approved'] is True:
                items[b['id']] = b['text']
        ids = selected[r['id']]
        check(ids and len(set(ids))==len(ids) and all(k in items for k in ids),
              'Select distinct approved bullets from each matching role.')
        group()
        if i==0:
            section('Experience')
        add(clean(r['title'])+' | '+clean(r['company']),12,True,2)
        add(r['start']+' - '+r['end'],10,space=6,color='#466076')
        for k in ids:
            add('- '+clean(items[k]), indent=8, hanging=stringWidth('- ', 'Helvetica', 11))
        groups[-1][-1] = (*groups[-1][-1][:-1],groups[-1][-1][-1]+9)
    for field in ('skills','certifications','education'):
        group()
        section(field.title())
        add(profile[field],space=12)
    def height(blocks):
        return sum(line[-1] for g in blocks for line in g)
    split = min(range(2,len(groups)),key=lambda i:max(height(groups[:i]),height(groups[i:])))
    pages = [groups[:split],groups[split:]]
    check(max(map(height,pages))<=708,'Page overflow. Remove lower-priority bullets or shorten the approved summary.')
    check(min(map(height,pages))>=180,'Too little content for two pages. Select more relevant evidence.')
    return pages


def render(job):
    p = job['profile']
    demo = p == EXAMPLE and job.get('demo') is True
    check(demo or (job.get('proceed') is True and job.get('verified') is True
          and p != EXAMPLE and 'example.org' not in p['contact']),
          'Confirm Proceed and review a personal source before rendering.')
    clean(p['version'])
    name = filename(job,demo)
    pages = layout(p,job['selected'])
    out = io.BytesIO()
    pdf = Canvas(out,pagesize=(612,792),invariant=True)
    pdf.setTitle(clean(p['name'])+' | Resume')
    pdf.setAuthor(clean(p['name']))
    for blocks in pages:
        y = 750
        for g in blocks:
            for line,font,size,x,color,step in g:
                pdf.setFont(font,size)
                pdf.setFillColor(color)
                pdf.drawString(50+x,y-size,line)
                y -= step
        pdf.showPage()
    pdf.save()
    raw = out.getvalue()
    reader = PdfReader(io.BytesIO(raw))
    check(len(reader.pages)==2,'Invalid page count.')
    clean(reader.metadata.title)
    clean(reader.metadata.author)
    texts = []
    for page,blocks in zip(reader.pages,pages):
        actual = ' '.join(page.extract_text().split())
        check(actual == ' '.join(row[0] for g in blocks for row in g),
              'PDF reading order or text mismatch. Check special characters.')
        texts.append(actual)
    def encoded(data):
        return base64.b64encode(data).decode()
    images = []
    document = pdfium.PdfDocument(raw)
    try:
        for page in document:
            buf = io.BytesIO()
            page.render(scale=1.6).to_pil().save(buf,format='PNG')
            images.append(encoded(buf.getvalue()))
    finally:
        document.close()
    return dict(filename=name,pdf=encoded(raw),images=images,text=' '.join(texts))


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,status,kind,body):
        self.send_response(status)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' https://accounts.google.com https://apis.google.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; connect-src 'self' https://sheets.googleapis.com https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com https://content.googleapis.com; worker-src 'self' blob: https://cdnjs.cloudflare.com; img-src data: blob:; frame-src 'self' blob: https://accounts.google.com https://docs.google.com https://drive.google.com https://content.googleapis.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        key = self.path[1:] or 'index.html'
        if self.headers.get('Host') != HOST or key not in PUBLIC:
            return self.send_error(404)
        self.reply(200,PUBLIC[key],(ROOT/key).read_bytes())

    def do_POST(self):
        if (self.path!='/render' or self.headers.get('Host')!=HOST or
            self.headers.get('Origin')!='http://'+HOST or
            self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        try:
            length = int(self.headers['Content-Length'])
            check(0<length<=500000,'Invalid request size.')
            result = render(json.loads(self.rfile.read(length)))
            self.reply(200,'application/json',json.dumps(result).encode())
        except Exception as exc:
            msg = str(exc) if type(exc)==ValueError else 'Check the profile structure against the sample.'
            self.reply(400,'application/json',json.dumps({'error':msg}).encode())


if __name__=='__main__':
    with HTTPServer(('127.0.0.1',8746),Handler) as server:
        print('Open http://'+HOST+'  |  Ctrl+C to stop',flush=True)
        if '--open' in sys.argv:
            webbrowser.open('http://'+HOST)
        server.serve_forever()
