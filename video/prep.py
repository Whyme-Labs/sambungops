# Turns the raw capture into edit-ready media: page recordings -> H.264 MP4 (short GOP for fast seeking),
# call tracks -> WAV, and every call's speech turns -> public/capture/edit.json (seconds on each scene's main page clock).
# Usage: python3 video/prep.py
import json, os, subprocess, numpy as np
D = os.path.join(os.path.dirname(__file__), 'public/capture')
T = json.load(open(os.path.join(D, 'timeline.json')))

def ff(*a): subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True)

def turns(wav, off, who):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'quiet', '-i', wav, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
                                     capture_output=True).stdout, '<i2').astype(float)
    act = [20 * np.log10(np.sqrt(np.mean(x[i:i + 800] ** 2)) / 32768 + 1e-9) > -42 for i in range(0, len(x), 800)]
    out, cur = [], None
    for j, v in enumerate(act + [False] * 8):  # 100 ms frames; gaps under 0.8 s stay inside one turn
        if v: cur = [j, j] if cur is None else [cur[0], j]
        elif cur and j - cur[1] > 7: out.append([round(off + cur[0] / 10, 2), round(off + cur[1] / 10 + .1, 2), who]); cur = None
    return out

edit = {}
for scene, t in T.items():
    main = 'tech' if 'tech' in t['videos'] else ('call' if 'call' in t['videos'] else 'desk')
    t0 = t['videos'][main]['t0']; e = {'main': main, 'videos': {}, 'audio': {}, 'turns': []}
    for name, v in t['videos'].items():
        src = os.path.join(D, os.path.basename(v['file'])); dst = src[:-5] + '.mp4'
        if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src):
            ff('-i', src, '-r', '30', '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-g', '15', '-pix_fmt', 'yuv420p', '-an', dst)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst], capture_output=True, text=True).stdout)
        e['videos'][name] = {'file': 'capture/' + os.path.basename(dst), 'offset': round((v['t0'] - t0) / 1000, 2), 'duration': round(dur, 2), 'w': v['w'], 'h': v['h']}
    for name, a in t.get('audio', {}).items():
        src = os.path.join(D, os.path.basename(a['file'])); dst = src[:-5] + '.wav'
        ff('-i', src, '-ac', '1', '-ar', '48000', dst)
        off = round((a['t0'] - t0) / 1000, 2)
        e['audio'][name] = {'file': 'capture/' + os.path.basename(dst), 'offset': off}
        e['turns'] += turns(dst, off, 'agent' if name.endswith('remote') else 'caller')
    e['turns'].sort()
    e['events'] = [{'t': round((x['t'] - t0) / 1000, 2), **{k: v for k, v in x.items() if k != 't'}} for x in t['events']]
    edit[scene] = e
json.dump(edit, open(os.path.join(D, 'edit.json'), 'w'), indent=1)
for s, e in edit.items(): print(s, len(e['turns']), 'turns', {k: v['duration'] for k, v in e['videos'].items()})
