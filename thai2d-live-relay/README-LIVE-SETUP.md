# THAI2D live relay

The GitHub Pages website is served over HTTPS. The APK's original API and
Socket.IO endpoints use plain HTTP, so a browser page cannot reliably call
them directly. This Node service is a relay; it forwards data without
generating or changing results.

## Deploy

1. Upload these files to the `soelayusa2-boop/THAI2D` GitHub repository.
   They can be placed in a new folder named `thai2d-live-relay/`.
2. In Render, choose **New → Web Service** and connect the repository.
3. Set the Root Directory to `thai2d-live-relay`.
4. Set Build Command to `npm install` and Start Command to `npm start`.
5. Deploy. Open `https://YOUR-RENDER-SERVICE.onrender.com/health`.
   A healthy service returns JSON containing `"ok":true`.
6. In the existing `index.html`, replace
   `https://YOUR-RENDER-SERVICE.onrender.com` in `LIVE_PROXY_URL` with
   the exact HTTPS URL Render assigned.

## APK endpoints extracted from base-2.apk

- Socket.IO live feed: `http://139.59.103.80:3330`, event `live_price`
- 2D history: `http://139.59.103.80:3330/get_history`
- Thai 3D: `http://139.59.103.80:3330/get_thai3d_data?rowsPerPage=1000&page=0`
- 3D live video ID: `http://139.59.103.80:3330/get_ttdlive_id`
- Holidays: `http://139.59.103.80:3070/get_holidays`
- 3D history: `http://167.99.75.224:3000/get_history_3d`

## Important

The upstream hosts did not respond during the initial connectivity test.
After deployment, check the service logs and `/health`; `/health` only
confirms the relay process is running, not that the original APK server is
online. API routes return HTTP 502 if an upstream service is unavailable.
Do not treat that as a valid 2D result.

The existing `index.html` remains unchanged by this package. This avoids
overwriting the site's current sections. The live page still needs the Render URL configured after deployment.
