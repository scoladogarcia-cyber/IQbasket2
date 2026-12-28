import copy, json, os, sys, unittest
from pathlib import Path
from export_reviewed_clip import build_clip

VISION_DIR=os.environ.get("IQ_VISION_DIR")
@unittest.skipUnless(VISION_DIR,"Set IQ_VISION_DIR to the local Vision 3.1 installation")
class Export(unittest.TestCase):
    def setUp(self):
        sys.path.insert(0,VISION_DIR)
        import engine
        self.engine=engine
        self.proj={"schema":"iqbasket.vision/2","video":{"sha256":"a"*64,"path":"PRIVATE_PATH"},"roster":{"private-player":{"name":"PRIVATE_NAME"}},"identities":{"1":[{"player":"private-player","start":0,"end":2}]},"calibrations":[{"start":0,"end":2,"H":[[1,0,0],[0,1,0],[0,0,1]]}],"samples":[{"t":t,"detections":[{"track":"1","box":[x-1,2,x+1,4]}]} for t,x in [(0,3),(1,4),(2,5)]]}
        self.review={"reviewed":True,"title":"Test","startMs":0,"endMs":2000,"court":"half","orientation":"near-left","roles":{"private-player":"off_1"}}
    def test_orientation_and_private_fields(self):
        r=build_clip(self.engine,self.proj,self.review);f=r["clip"]["frames"];self.assertEqual((f[0]["entities"][0]["x"],f[0]["entities"][0]["y"]),(4,3))
        self.assertNotIn("PRIVATE",json.dumps(r));self.assertNotIn("private-player",json.dumps(r));self.assertEqual(f[2]["entities"][0]["y"],5)
        rev={**self.review,"court":"full","orientation":"near-right"};f=build_clip(self.engine,self.proj,rev)["clip"]["frames"];self.assertEqual((f[0]["entities"][0]["x"],f[0]["entities"][0]["y"]),(11,25))
    def test_unreviewed_or_missing_rejected(self):
        with self.assertRaises(ValueError):build_clip(self.engine,self.proj,{**self.review,"reviewed":False})
        p=copy.deepcopy(self.proj);p["calibrations"]=[];self.assertRaises(ValueError,build_clip,self.engine,p,self.review)
        p=copy.deepcopy(self.proj);p["samples"][1]["detections"]=[];self.assertRaises(ValueError,build_clip,self.engine,p,self.review)
    def test_real_project_unreviewed_rejected(self):
        source=Path(VISION_DIR)/"examples/video_test.iqv.json"
        if not source.exists():self.skipTest("No test project")
        p=self.engine.load_project(source)
        with self.assertRaises(ValueError):build_clip(self.engine,p,self.review)
if __name__=="__main__":unittest.main()
