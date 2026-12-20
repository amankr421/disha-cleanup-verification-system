import sys, asyncio, time
from pathlib import Path
sys.path.insert(0, str(Path('../ml-service').resolve()))
import app
import cv2
async def local(name):
    assert name in ['original','after','partial','low','other']
    return cv2.imread('.private/'+name+'.jpg')
app.download_image = local
assert app.cleanup_model is None and app.detector_model is None
async def main():
    for name in ['after','original','other','partial','low']:
        start=time.perf_counter()
        response=await app.verify_cleanup(app.VerifyRequest(issue_id='local',before_url='original',after_url=name))
        print(name,response.verdict,response.confidence_score,response.clean_area_confirmed,round((time.perf_counter()-start)*1000,1))
asyncio.run(main())
