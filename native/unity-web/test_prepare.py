import hashlib
import json
import math
import re
import unittest

import prepare as adapter


class TestParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = (adapter.ROOT / 'tests/artifacts/native/parity-fixture-v1.json').read_bytes()
        cls.fixture = json.loads(cls.raw)
        cls.data = adapter.make_payload(cls.raw)

    def test_source_identity_and_output_editor_pin(self):
        s = self.data
        self.assertEqual(s['fixtureSha'], hashlib.sha256(self.raw).hexdigest())
        self.assertEqual(s['segmentId'], 'seg-main-01')
        self.assertEqual(s['lengthM'], 1195)
        body = (json.dumps(s, allow_nan=False, separators=(',', ':'))+'\n').encode('utf-8')
        self.assertEqual(adapter.BLOB.read_bytes(), body)
        editor = (adapter.HERE/'Assets/Editor/LowerGorgeParity.cs').read_text()
        pin = re.search(r'const string InputHash = "([a-f0-9]{64})";', editor).group(1)
        self.assertEqual(hashlib.sha256(body).hexdigest(), pin)

    def test_refuses_modified_source(self):
        with self.assertRaisesRegex(ValueError, 'Source fixture changed'):
            adapter.make_payload(self.raw+b' ')

    def test_all_242_pairs_against_measured_edges(self):
        rows = self.fixture['samples']
        verts = self.data['vertices']
        self.assertEqual(len(rows), 242)
        self.assertEqual(len(verts), 484)
        for i, row in enumerate(rows):
            left, right = verts[2*i:2*i+2]
            for vertex, key in ((left,'leftEdgeCm'), (right,'rightEdgeCm')):
                source = row[key]
                v = tuple(vertex[k] for k in 'xyz')
                self.assertLess(math.dist(v, (source['y']/100,source['z']/100,source['x']/100)), .000125)
            self.assertAlmostEqual(math.dist(tuple(left.values()),tuple(right.values())), row['widthCm']/100, delta=.001)

    def test_bounds_spawn_yaw_and_ford(self):
        for key, low, high in zip('xyz', (-2.09219,0,-.18091), (97.95972,108,1170)):
            vals = [v[key] for v in self.data['vertices']]
            self.assertAlmostEqual(min(vals), low, places=4)
            self.assertAlmostEqual(max(vals), high, places=4)
        self.assertAlmostEqual(self.data['spawnYawDeg'],4.19380816678394)
        self.assertLess(math.dist(tuple(self.data['spawnM'].values()),(1.47423,.78647,19.91684)),1e-7)
        self.assertEqual((self.data['fordStartM'],self.data['fordEndM'],self.data['fordMaxDepthM']),(700,776.75,.45))

    def test_full_manifold_strip_and_no_flipped_faces(self):
        inds = self.data['triangles']
        verts = self.data['vertices']
        self.assertEqual(len(inds), 482*3)
        for segment in range(241):
            offset=2*segment
            a,b,c,d,e,f = inds[6*segment:6*segment+6]
            self.assertEqual({a,b,c}, {offset,offset+1,offset+2})
            self.assertEqual({d,e,f}, {offset+1,offset+2,offset+3})
            for x,y,z in ((a,b,c),(d,e,f)):
                p,q,r=(verts[t] for t in (x,y,z))
                det=(q['z']-p['z'])*(r['x']-p['x'])-(q['x']-p['x'])*(r['z']-p['z'])
                self.assertGreater(det,1e-6)


if __name__ == '__main__':
    unittest.main()
