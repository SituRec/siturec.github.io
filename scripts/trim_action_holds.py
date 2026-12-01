"""Shorten 30 fps action previews from 1.5 s to 1 s at each end, losslessly.

An MP4 edit list selects the exact presentation-frame range. Encoded samples
and codec settings remain byte-for-byte unchanged, including decoder preroll.
Run against the original recordings, not an already trimmed output directory.
"""
import argparse
import hashlib
import json
from itertools import groupby
import struct
from pathlib import Path


def boxes(data):
    pos = 0
    while pos < len(data):
        size, kind = struct.unpack_from('>I4s', data, pos)
        header = 8
        if size == 1:
            size = struct.unpack_from('>Q', data, pos + 8)[0]
            header = 16
        elif size == 0:
            size = len(data) - pos
        assert header <= size <= len(data) - pos
        yield kind, data[pos + header:pos + size], data[pos:pos + size]
        pos += size
    assert pos == len(data)


def box(kind, body):
    return struct.pack('>I4s', len(body) + 8, kind) + body


def child(data, kind):
    matches = [body for name, body, _ in boxes(data) if name == kind]
    assert len(matches) == 1, (kind, len(matches))
    return matches[0]


def table(data, signed=False):
    count = struct.unpack_from('>I', data, 4)[0]
    return [struct.unpack_from('>Ii' if signed else '>II', data, 8 + i * 8) for i in range(count)]


def trim(data):
    top = list(boxes(data))
    moov = child(data, b'moov')
    mvhd = child(moov, b'mvhd')
    assert mvhd[0] == 0
    movie_scale = struct.unpack_from('>I', mvhd, 12)[0]
    trak = child(moov, b'trak')
    assert not any(kind == b'edts' for kind, _, _ in boxes(trak)), 'Already edited; use original files'
    mdia = child(trak, b'mdia')
    assert child(mdia, b'hdlr')[8:12] == b'vide'
    mdhd = child(mdia, b'mdhd')
    assert mdhd[0] == 0
    media_scale = struct.unpack_from('>I', mdhd, 12)[0]
    stbl = child(child(mdia, b'minf'), b'stbl')
    count = struct.unpack_from('>I', child(stbl, b'stsz'), 8)[0]
    deltas = [delta for n, delta in table(child(stbl, b'stts')) for _ in range(n)]
    assert len(deltas) == count and len(set(deltas)) == 1
    tick = deltas[0]
    assert media_scale == 30 * tick
    ctts = next((body for kind, body, _ in boxes(stbl) if kind == b'ctts'), None)
    offsets = [offset for n, offset in table(ctts, ctts[0] == 1) for _ in range(n)] if ctts else [0] * count
    assert len(offsets) == count
    pts = sorted(i * tick + offsets[i] for i in range(count))
    assert all(b - a == tick for a, b in zip(pts, pts[1:]))
    cut = 15
    assert count > cut * 2
    start, end = pts[cut], pts[-cut]
    assert (end - start) * movie_scale % media_scale == 0
    duration = (end - start) * movie_scale // media_scale
    edit = box(b'edts', box(b'elst', struct.pack('>II I i hh', 0, 1, duration, start, 1, 0)))
    # Retain the decode prefix (including B-frame reference preroll), while
    # ending its sample timeline at the chosen presentation boundary.
    keep = end // tick
    assert end % tick == 0 and keep <= count
    retained_pts = sorted(i * tick + offsets[i] for i in range(keep)
                          if start <= i * tick + offsets[i] < end)
    assert retained_pts == pts[cut:-cut], 'A retained presentation frame lost its decode sample'
    stsc = child(stbl, b'stsc')
    assert struct.unpack_from('>IIII', stsc, 4) == (1, 1, count, 1)
    assert struct.unpack_from('>I', child(stbl, b'stco'), 4)[0] == 1
    assert next(i for i, (k, _, _) in enumerate(top) if k == b'moov') < next(i for i, (k, _, _) in enumerate(top) if k == b'mdat')

    def patch(body, parent, shift):
        result = []
        for kind, payload, raw in boxes(body):
            if kind in (b'trak', b'mdia', b'minf', b'stbl'):
                raw = box(kind, patch(payload, kind, shift))
            elif kind in (b'mvhd', b'tkhd', b'mdhd'):
                assert payload[0] == 0
                changed = bytearray(payload)
                # Chromium derives the playback end from mdhd as well as elst.
                # Keep preroll but cap the media timeline at the selected end.
                struct.pack_into('>I', changed, 20 if kind == b'tkhd' else 16,
                                 end if kind == b'mdhd' else duration)
                raw = box(kind, changed)
            elif kind == b'stts':
                raw = box(kind, struct.pack('>IIII', 0, 1, keep, tick))
            elif kind == b'ctts':
                runs = [(len(list(items)), offset) for offset, items in groupby(offsets[:keep])]
                fmt = '>Ii' if payload[0] == 1 else '>II'
                raw = box(kind, payload[:4] + struct.pack('>I', len(runs)) +
                          b''.join(struct.pack(fmt, n, offset) for n, offset in runs))
            elif kind == b'stsz':
                assert struct.unpack_from('>I', payload, 4)[0] == 0
                raw = box(kind, payload[:8] + struct.pack('>I', keep) + payload[12:12 + keep * 4])
            elif kind == b'stsc':
                raw = box(kind, struct.pack('>IIIII', 0, 1, 1, keep, 1))
            elif kind == b'stss':
                sync = [i[0] for i in struct.iter_unpack('>I', payload[8:]) if i[0] <= keep]
                raw = box(kind, payload[:4] + struct.pack('>I', len(sync)) +
                          b''.join(struct.pack('>I', i) for i in sync))
            elif kind in (b'stco', b'co64'):
                changed = bytearray(payload)
                n = struct.unpack_from('>I', payload, 4)[0]
                fmt, stride = ('>I', 4) if kind == b'stco' else ('>Q', 8)
                for i in range(n):
                    at = 8 + i * stride
                    offset = struct.unpack_from(fmt, payload, at)[0]
                    struct.pack_into(fmt, changed, at, offset + shift)
                raw = box(kind, changed)
            result.append(raw)
            if parent == b'trak' and kind == b'tkhd':
                result.append(edit)
        return b''.join(result)

    shift = len(patch(moov, b'moov', 0)) - len(moov)
    output = b''.join(box(k, patch(body, k, shift)) if k == b'moov' else raw for k, body, raw in top)
    assert child(output, b'mdat') == child(data, b'mdat'), 'Encoded samples changed'
    new_stbl = child(child(child(child(child(output, b'moov'), b'trak'), b'mdia'), b'minf'), b'stbl')
    assert child(new_stbl, b'stsd') == child(stbl, b'stsd'), 'Codec settings changed'
    return output, {'source_frames': count, 'visible_frames': count - 30,
                    'trim_start_frames': 15, 'trim_end_frames': 15,
                    'visible_seconds': duration / movie_scale,
                    'source_sha256': hashlib.sha256(data).hexdigest(),
                    'output_sha256': hashlib.sha256(output).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    assert args.source.resolve() != args.destination.resolve()
    report = {}
    # Validate every input before replacing any output.
    for source in sorted(args.source.glob('*.mp4')):
        if not (args.destination / source.name).exists():
            continue
        _, report[source.stem] = trim(source.read_bytes())
    assert len(report) == 16, f'Expected 16 action clips, found {len(report)}'
    for name in report:
        data, _ = trim((args.source / (name + '.mp4')).read_bytes())
        target = args.destination / (name + '.mp4')
        temporary = target.with_suffix('.pending.mp4')
        temporary.write_bytes(data)
        temporary.replace(target)
    args.report.write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
