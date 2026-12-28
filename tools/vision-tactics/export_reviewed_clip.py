"""Offline adapter for IQBasket Vision 3.1. Uses existing calibrated engine.
No video, images, pixel coordinates, roster IDs or paths are written to output.
The coach must review the selected interval and affirm the orientation/roles.
"""
import argparse, hashlib, json, math, sys
from pathlib import Path

def build_clip(engine, project, review):
    if project.get("schema")!="iqbasket.vision/2" or review.get("reviewed") is not True:
        raise ValueError("A reviewed Vision 3.1 project and explicit review are required")
    start,end=review["startMs"],review["endMs"]
    if isinstance(start,bool) or isinstance(end,bool) or not all(isinstance(v,int) for v in (start,end)) or not 0<=start<end<=86400000 or end-start>120000:
        raise ValueError("Invalid reviewed interval (maximum 120 seconds)")
    title=review["title"].strip();court=review["court"];orientation=review["orientation"]
    if not title or len(title)>100 or court not in ("half","full") or orientation not in ("near-left","near-right"):
        raise ValueError("Invalid title, court or orientation")
    roles=review["roles"]
    if not isinstance(roles,dict) or not 1<=len(roles)<=10:
        raise ValueError("Map 1-10 confirmed players to anonymous roles")
    allowed={f"{kind}_{i}":(typ,str(i)) for kind,typ in (("off","attacker"),("def","defender")) for i in range(1,6)}
    if len(set(roles.values()))!=len(roles) or any(v not in allowed for v in roles.values()) or any(k not in project.get("roster",{}) for k in roles):
        raise ValueError("Invalid or duplicated role mapping")
    # Vision engine already handles its court homography and confirmed identities.
    # Require ONE committed calibration covering the entire interval (fixed camera).
    covering=[i for i,c in enumerate(project.get("calibrations",[])) if c["start"]<=start/1000 and c["end"]>=end/1000]
    if not covering:raise ValueError("A committed calibration must cover the whole clip")
    if any(c["start"]<=end/1000 and c["end"]>=start/1000 for c in project["calibrations"][covering[-1]+1:]):
        raise ValueError("Overlapping calibration; review a single stable camera segment")
    # Duplicate assigned identity in a sample must be corrected, not silently overwritten.
    for sample in project.get("samples",[]):
        t=sample["t"]
        if start<=round(t*1000)<=end:
            seen=[engine.identity(project,d["track"],t) for d in sample["detections"]]
            if any(seen.count(k)>1 for k in roles):raise ValueError("Duplicate reviewed identity in sample")
    frames=[];times=[];limit=14 if court=="half" else 28
    last=None
    for t,points in engine.calibrated(project):
        ms=round(t*1000)
        if not start<=ms<=end:continue
        if not all(k in points for k in roles):
            raise ValueError("Missing or occluded reviewed role; correct the clip or shorten it")
        if last is not None and (ms<=last or ms-last>1500):raise ValueError("Non-monotonic or discontinuous calibrated samples")
        last=ms
        if len(times)>=80: raise ValueError("Select a shorter interval or lower the Vision sampling frequency")
        entities=[]
        for local,role in roles.items():
            long,wide=map(float,points[local])
            # Vision world is (length 0..28, width 0..15).
            # The editor is (width 0..15, depth 0..28), rotated for the other baseline.
            x,y=(wide,long) if orientation=="near-left" else (15-wide,28-long)
            if not all(math.isfinite(v) for v in (x,y)) or not 0<=x<=15 or not 0<=y<=limit:
                raise ValueError("Role outside the reviewed court or half-court; check orientation")
            kind,label=allowed[role];entities.append(dict(roleId=role,type=kind,label=label,x=round(x,4),y=round(y,4)))
        frames.append(dict(entities=entities));times.append(ms)
    if len(frames)<2 or times[0]-start>1000 or end-times[-1]>1000:raise ValueError("Insufficient calibrated coverage")
    for i,f in enumerate(frames):
        dt=times[i+1]-times[i] if i+1<len(times) else times[-1]-times[-2]
        if not 100<=dt<=15000:raise ValueError("Samples must be spaced 100-15000 ms; select a lower sampling rate")
        f["durationMs"]=dt
    video_hash=project.get("video",{}).get("sha256","")
    if not isinstance(video_hash,str) or len(video_hash)!=64 or any(c not in "0123456789abcdef" for c in video_hash.lower()):
        raise ValueError("The saved Vision project must have a verified video identity")
    # Opaque reference, not a local path, athlete name or the source video hash.
    clip_id=hashlib.sha256(("iqbasket.tactics.clip.v1:"+video_hash).encode()).hexdigest()
    return dict(schema="iqbasket.vision.tactics-clip",version=1,clip=dict(
        reviewStatus="approved",coordinateSystem="fiba-metres-v1",clipId=clip_id,title=title,
        type="scouting",court=court,startMs=times[0],endMs=times[-1],frames=frames))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vision-dir",required=True,type=Path,help="Directory containing Vision 3.1 engine.py")
    parser.add_argument("--project",required=True,type=Path)
    parser.add_argument("--review",required=True,type=Path)
    parser.add_argument("--output",required=True,type=Path)
    args=parser.parse_args()
    if args.output.resolve() in (args.project.resolve(),args.review.resolve()):parser.error("Never overwrite the original project or review")
    sys.path.insert(0,str(args.vision_dir.resolve()))
    import engine
    project=engine.load_project(args.project)
    result=build_clip(engine,project,json.loads(args.review.read_text(encoding="utf-8")))
    with args.output.open("x",encoding="utf-8") as out:json.dump(result,out,ensure_ascii=False,allow_nan=False,indent=2)
    print("Reviewed anonymized clip exported locally:",args.output)
if __name__=="__main__":main()
