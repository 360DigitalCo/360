
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const state = {
    data:null,
    metric:"temperature",
    airKey:"",
    alertsKey:"",
    airLoadedAt:0,
    alertsLoadedAt:0,
    airController:null,
    alertsController:null,
    radarLayer:null,
    radarTimer:null,
    radarMap:null,
    radarFrames:[],
    radarHost:"",
    radarIndex:0,
    radarLoadedAt:0,
    radarLoading:false,
    radarLoadPromise:null,
    radarPlaying:false,
    radarLoadingFrame:false,
    radarPendingIndex:null,
    radarLayerCache:{},
    radarLastUsed:{},
    mapView:"radar",
    eventLayer:null,
    alertLayer:null,
    mapRequest:0,
    mapMoveTimer:null
  };

  const safeText = (node,value) => { if(node) node.textContent = value == null ? "" : String(value); };
  const unit = () => localStorage.getItem("360_weather_unit") === "F" ? "F" : "C";
  const temp = value => unit() === "F" ? Math.round(value * 9 / 5 + 32) + "°" : Math.round(value) + "°";
  const number = (value,digits=0) => Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "—";

  function currentHourIndex(data){
    const times = data?.hourly?.time || [];
    const current = data?.current?.time || "";
    let index = times.findIndex(value => value >= current);
    return index < 0 ? 0 : index;
  }

  function makeBrief(data){
    const hourly = data.hourly || {};
    const start = currentHourIndex(data);
    const end = Math.min(start + 12, (hourly.time || []).length);
    const rain = [];
    let maxWind = 0;
    let maxTemp = -Infinity;
    let minTemp = Infinity;

    for(let i=start;i<end;i++){
      const probability = Number(hourly.precipitation_probability?.[i] || 0);
      const wind = Number(hourly.wind_gusts_10m?.[i] ?? hourly.wind_speed_10m?.[i] ?? 0);
      const value = Number(hourly.temperature_2m?.[i]);
      if(probability >= 40) rain.push({time:hourly.time[i],probability});
      if(Number.isFinite(wind)) maxWind = Math.max(maxWind,wind);
      if(Number.isFinite(value)){
        maxTemp = Math.max(maxTemp,value);
        minTemp = Math.min(minTemp,value);
      }
    }

    const current = Number(data.current?.temperature_2m);
    let headline = "Conditions look fairly steady over the next several hours.";
    if(rain.length){
      const at = rain[0].time.slice(11,16);
      headline = "Rain is possible around " + at + ", with the highest near-term chance at " + Math.max(...rain.map(item => item.probability)) + "%.";
    }else if(maxWind >= 45){
      headline = "Gusty conditions are expected, with forecast gusts reaching about " + Math.round(maxWind) + " km/h.";
    }else if(Number.isFinite(current) && Number.isFinite(maxTemp) && Number.isFinite(minTemp) && maxTemp - minTemp >= 7){
      headline = "Temperatures may swing by about " + Math.round((maxTemp-minTemp) * (unit()==="F" ? 9/5 : 1)) + "°" + unit() + " through the next 12 hours.";
    }else if(data.current?.weather_code >= 95){
      headline = "Thunderstorms are currently being reported in the forecast. Check the alert panel before heading out.";
    }else if(data.current?.weather_code >= 61 && data.current?.weather_code <= 82){
      headline = "Wet weather is in the current forecast. Keep rain gear nearby.";
    }

    safeText($("wx4BriefText"),headline);
    const tags = [];
    if(Number.isFinite(current)) tags.push("Now " + temp(current));
    if(Number.isFinite(maxWind)) tags.push("Peak gust " + Math.round(maxWind) + " km/h");
    if(rain.length) tags.push("Rain chance " + Math.max(...rain.map(item => item.probability)) + "%");
    if(Number.isFinite(data.daily?.uv_index_max?.[0])) tags.push("UV " + number(data.daily.uv_index_max[0],1));
    const box = $("wx4BriefTags");
    if(box){
      box.replaceChildren();
      tags.forEach(label => {
        const span = document.createElement("span");
        span.className = "wx4-tag";
        span.textContent = label;
        box.appendChild(span);
      });
    }
  }

  function aqiBand(value){
    if(value <= 50) return ["Good","Air quality is considered satisfactory.", "good"];
    if(value <= 100) return ["Moderate","Unusually sensitive people may want to reduce prolonged outdoor exertion.", "moderate"];
    if(value <= 150) return ["Unhealthy for sensitive groups","Sensitive groups may experience effects. Consider shorter outdoor activity.", "sensitive"];
    if(value <= 200) return ["Unhealthy","Consider reducing prolonged outdoor exertion.", "unhealthy"];
    if(value <= 300) return ["Very unhealthy","Health alert: reduce outdoor exertion.", "very-unhealthy"];
    return ["Hazardous","Health warning: avoid prolonged outdoor exertion.", "hazardous"];
  }

  async function loadAir(data){
    const key = data._lat.toFixed(3) + "," + data._lon.toFixed(3);
    if(state.airKey === key && Date.now()-state.airLoadedAt < 10*60*1000) return;
    state.airKey = key;
    state.airLoadedAt = Date.now();
    if(state.airController) state.airController.abort();
    state.airController = new AbortController();
    safeText($("wx4AqiLabel"),"Loading air quality…");
    try{
      const url = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + data._lat +
        "&longitude=" + data._lon +
        "&current=us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto";
      const response = await fetch(url,{signal:state.airController.signal});
      if(!response.ok) throw new Error("Air quality service returned " + response.status);
      const result = await response.json();
      const current = result.current || {};
      const aqi = Number(current.us_aqi);
      if(!Number.isFinite(aqi)) throw new Error("AQI not available for this location");
      const band = aqiBand(aqi);
      const value = $("wx4AqiValue");
      value.className = "wx4-aqi-value " + band[2];
      safeText(value,Math.round(aqi));
      safeText($("wx4AqiLabel"),band[0]);
      safeText($("wx4AqiCopy"),band[1]);

      const pollutants = [
        ["PM2.5",current.pm2_5,"µg/m³"],
        ["PM10",current.pm10,"µg/m³"],
        ["Ozone",current.ozone,"µg/m³"],
        ["Nitrogen dioxide",current.nitrogen_dioxide,"µg/m³"]
      ];
      const list = $("wx4Pollutants");
      list.replaceChildren();
      pollutants.forEach(([label,value,unitLabel]) => {
        const item = document.createElement("div");
        item.className = "wx4-pollutant";
        const name = document.createElement("span");
        name.textContent = label;
        const reading = document.createElement("strong");
        reading.textContent = Number.isFinite(Number(value)) ? number(value,1) + " " + unitLabel : "—";
        item.append(name,reading);
        list.appendChild(item);
      });
    }catch(error){
      if(error.name === "AbortError") return;
      safeText($("wx4AqiLabel"),"Air quality unavailable");
      safeText($("wx4AqiCopy"),"The air-quality feed could not be loaded for this location.");
      safeText($("wx4AqiValue"),"—");
      $("wx4AqiValue").className = "wx4-aqi-value";
      $("wx4Pollutants").replaceChildren();
    }
  }

  function nwsCovers(lat,lon){
    const lower48 = lat >= 24 && lat <= 50 && lon >= -126 && lon <= -66;
    const alaska = lat >= 51 && lat <= 72 && lon >= -180 && lon <= -129;
    const hawaii = lat >= 18 && lat <= 23 && lon >= -161 && lon <= -154;
    return lower48 || alaska || hawaii;
  }

  async function loadAlerts(data){
    const key = data._lat.toFixed(3) + "," + data._lon.toFixed(3);
    const panel = $("wx4Alerts");
    if(!nwsCovers(data._lat,data._lon)){
      panel.style.display = "none";
      return;
    }
    panel.style.display = "";
    if(state.alertsKey === key && Date.now()-state.alertsLoadedAt < 5*60*1000) return;
    state.alertsKey = key;
    state.alertsLoadedAt = Date.now();
    if(state.alertsController) state.alertsController.abort();
    state.alertsController = new AbortController();
    safeText($("wx4AlertsBody"),"Checking official National Weather Service alerts…");
    try{
      const url = "https://api.weather.gov/alerts/active?point=" + data._lat.toFixed(4) + "," + data._lon.toFixed(4);
      const response = await fetch(url,{
        headers:{Accept:"application/geo+json"},
        signal:state.alertsController.signal
      });
      if(!response.ok) throw new Error("NWS returned " + response.status);
      const payload = await response.json();
      const features = Array.isArray(payload.features) ? payload.features : [];
      const body = $("wx4AlertsBody");
      body.replaceChildren();
      if(!features.length){
        const empty = document.createElement("p");
        empty.className = "wx4-empty";
        empty.textContent = "No active NWS watches, warnings, or advisories are listed for this point.";
        body.appendChild(empty);
        return;
      }
      features.slice(0,5).forEach(feature => {
        const props = feature.properties || {};
        const card = document.createElement("article");
        const severity = String(props.severity || "").toLowerCase();
        card.className = "wx4-alert" + (severity === "extreme" ? " extreme" : severity === "severe" ? " severe" : "");
        const title = document.createElement("strong");
        title.textContent = props.event || "Weather alert";
        const details = document.createElement("p");
        details.textContent = props.headline || props.description?.slice(0,220) || "See the official alert for details.";
        card.append(title,details);
        if(props.ends){
          const end = document.createElement("p");
          end.textContent = "Expires " + new Date(props.ends).toLocaleString();
          card.appendChild(end);
        }
        body.appendChild(card);
      });
    }catch(error){
      if(error.name === "AbortError") return;
      const body = $("wx4AlertsBody");
      body.replaceChildren();
      const empty = document.createElement("p");
      empty.className = "wx4-empty";
      empty.textContent = "Official alerts could not be retrieved right now. Check weather.gov for current notices.";
      body.appendChild(empty);
    }
  }

  function savedPlaces(){
    try{
      const value = JSON.parse(localStorage.getItem("360_weather_saved_places") || "[]");
      return Array.isArray(value) ? value.filter(item => item && item.name && Number.isFinite(item.lat) && Number.isFinite(item.lon)).slice(0,6) : [];
    }catch(_){ return []; }
  }

  function renderPlaces(){
    const list = $("wx4Places");
    if(!list) return;
    list.replaceChildren();
    const places = savedPlaces();
    if(!places.length){
      const empty = document.createElement("span");
      empty.className = "wx4-empty";
      empty.textContent = "Save a location to keep it here for quick access.";
      list.appendChild(empty);
      return;
    }
    places.forEach((place,index) => {
      const chip = document.createElement("button");
      chip.className = "wx4-place";
      chip.type = "button";
      chip.title = "Load " + place.name;
      const name = document.createElement("span");
      name.textContent = place.name;
      const remove = document.createElement("span");
      remove.className = "wx4-place-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label","Remove " + place.name);
      chip.append(name,remove);
      chip.addEventListener("click",event => {
        if(event.target === remove){
          event.stopPropagation();
          const next = savedPlaces().filter((_,i) => i !== index);
          localStorage.setItem("360_weather_saved_places",JSON.stringify(next));
          renderPlaces();
          return;
        }
        if(typeof window.loadCity === "function") window.loadCity(place.name);
      });
      list.appendChild(chip);
    });
  }

  function saveCurrentPlace(){
    const data = state.data;
    if(!data) return;
    const places = savedPlaces();
    const key = data._lat.toFixed(3) + "," + data._lon.toFixed(3);
    if(places.some(place => place.lat.toFixed(3) + "," + place.lon.toFixed(3) === key)) return;
    if(places.length >= 6) places.shift();
    places.push({name:data._cityName,lat:data._lat,lon:data._lon});
    localStorage.setItem("360_weather_saved_places",JSON.stringify(places));
    renderPlaces();
    safeText($("wx4SavePlace"),"Saved");
    setTimeout(() => safeText($("wx4SavePlace"),"Save place"),1200);
  }

  function renderChart(){
    const canvas = $("wx4Chart");
    const data = state.data;
    if(!canvas || !data?.hourly) return;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(280,rect.width);
    const height = 205;
    const dpr = Math.min(window.devicePixelRatio || 1,2);
    canvas.width = Math.round(width*dpr);
    canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);

    const hourly = data.hourly;
    const start = currentHourIndex(data);
    const count = Math.min(24,hourly.time.length-start);
    if(count < 2) return;

    let values = [];
    let label = "";
    let suffix = "";
    if(state.metric === "rain"){
      values = hourly.precipitation_probability.slice(start,start+count).map(value => Number(value || 0));
      label = "Rain chance";
      suffix = "%";
    }else if(state.metric === "wind"){
      values = (hourly.wind_speed_10m || hourly.wind_gusts_10m).slice(start,start+count).map(value => Number(value || 0));
      label = "Wind speed";
      suffix = " km/h";
    }else{
      values = hourly.temperature_2m.slice(start,start+count).map(value => unit() === "F" ? value*9/5+32 : Number(value));
      label = "Temperature";
      suffix = "°";
    }

    const left=36,right=12,top=16,bottom=30;
    const plotW=width-left-right,plotH=height-top-bottom;
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const pad = Math.max((maxVal-minVal)*.18,state.metric==="rain"?8:2);
    const low = state.metric==="temperature" ? minVal-pad : Math.max(0,minVal-pad);
    const high = maxVal+pad || 1;
    const x = i => left+(i/(count-1))*plotW;
    const y = value => top+((high-value)/(high-low))*plotH;

    ctx.font = "10px system-ui";
    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--br").trim() || "rgba(127,127,127,.2)";
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--mut").trim() || "#888";
    ctx.lineWidth = 1;
    for(let i=0;i<4;i++){
      const gy=top+(i/3)*plotH;
      ctx.beginPath();ctx.moveTo(left,gy);ctx.lineTo(width-right,gy);ctx.stroke();
      const value=high-(i/3)*(high-low);
      ctx.fillText(Math.round(value)+suffix,2,gy+3);
    }

    if(state.metric==="rain"){
      const barW=Math.max(3,plotW/count*.55);
      ctx.fillStyle="rgba(59,130,246,.5)";
      values.forEach((value,i)=>{
        const barH=(value/(high-low))*plotH;
        ctx.fillRect(x(i)-barW/2,top+plotH-barH,barW,barH);
      });
    }else{
      const color = getComputedStyle(document.body).getPropertyValue("--a").trim() || "#3b82f6";
      ctx.beginPath();
      values.forEach((value,i)=>i===0?ctx.moveTo(x(i),y(value)):ctx.lineTo(x(i),y(value)));
      ctx.lineTo(x(count-1),top+plotH);
      ctx.lineTo(x(0),top+plotH);
      ctx.closePath();
      ctx.fillStyle="rgba(59,130,246,.10)";
      ctx.fill();
      ctx.beginPath();
      values.forEach((value,i)=>i===0?ctx.moveTo(x(i),y(value)):ctx.lineTo(x(i),y(value)));
      ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.lineCap="round";ctx.stroke();
      values.forEach((value,i)=>{
        if(i%4===0 || i===count-1){
          ctx.beginPath();ctx.arc(x(i),y(value),3,0,Math.PI*2);
          ctx.fillStyle=color;ctx.fill();
        }
      });
    }

    for(let i=0;i<count;i+=Math.max(1,Math.floor(count/6))){
      const time = hourly.time[start+i] || "";
      const labelTime = time.slice(11,16);
      ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--mut").trim() || "#888";
      ctx.fillText(labelTime,x(i)-14,height-9);
    }
    const max = Math.max(...values);
    const min = Math.min(...values);
    safeText($("wx4ChartSummary"),label + ": " + (state.metric==="temperature" ? Math.round(minVal) + "° to " + Math.round(maxVal) + "°" : Math.round(min) + suffix + " to " + Math.round(max) + suffix) + " over the next " + count + " hours.");
  }



  function radarFrameUrl(frame){
    return state.radarHost + frame.path + "/" +
      (window.devicePixelRatio>=2?512:256) + "/{z}/{x}/{y}/2/1_1.png";
  }

  function radarLabel(frame){
    return new Date(frame.time*1000).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
  }

  function stopRadar(){
    state.radarPlaying=false;
    if(state.radarTimer){
      clearTimeout(state.radarTimer);
      state.radarTimer=null;
    }
    safeText($("wx4RadarPlay"),"Play");
    $("wx4RadarPlay")?.classList.remove("active");
  }

  function trimRadarCache(){
    const keys=Object.keys(state.radarLayerCache);
    if(keys.length<=3) return;
    const keep=keys.sort((a,b)=>(state.radarLastUsed[b]||0)-(state.radarLastUsed[a]||0)).slice(0,3);
    keys.forEach(key=>{
      if(keep.includes(key)) return;
      const layer=state.radarLayerCache[key];
      if(state.radarMap && layer) state.radarMap.removeLayer(layer);
      delete state.radarLayerCache[key];
      delete state.radarLastUsed[key];
    });
  }

  function showRadarFrame(index){
    const frames=state.radarFrames;
    const map=state.radarMap;
    if(!frames.length || !map) return;
    index=(index+frames.length)%frames.length;

    if(state.radarLoadingFrame){
      state.radarPendingIndex=index;
      return;
    }

    const frame=frames[index];
    const key=String(index);
    const slider=$("wx4RadarSlider");

    if(state.radarLayerCache[key]){
      const nextLayer=state.radarLayerCache[key];
      if(state.radarLayer && state.radarLayer!==nextLayer) state.radarLayer.setOpacity(0);
      nextLayer.setOpacity(state.mapView==="radar" ? .78 : 0);
      state.radarLayer=nextLayer;
      state.radarIndex=index;
      state.radarLastUsed[key]=Date.now();
      slider.max=String(frames.length-1);
      slider.value=String(index);
      safeText($("wx4RadarTime"),radarLabel(frame)+" · "+(index+1)+"/"+frames.length);
      if(state.radarPlaying){
        state.radarTimer=setTimeout(()=>showRadarFrame(state.radarIndex+1),550);
      }
      return;
    }

    state.radarLoadingFrame=true;
    const layer=L.tileLayer(radarFrameUrl(frame),{
      tileSize:256,
      maxNativeZoom:7,
      maxZoom:12,
      opacity:0,
      updateWhenIdle:true,
      keepBuffer:1,
      attribution:'Weather data by <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>'
    });

    let settled=false;
    const finish=()=>{
      if(settled) return;
      settled=true;
      clearTimeout(fallbackTimer);
      if(state.radarMap!==map){
        map.removeLayer(layer);
        state.radarLoadingFrame=false;
        return;
      }
      if(state.radarLayer && state.radarLayer!==layer) state.radarLayer.setOpacity(0);
      layer.setOpacity(state.mapView==="radar" ? .78 : 0);
      state.radarLayer=layer;
      state.radarLayerCache[key]=layer;
      state.radarLastUsed[key]=Date.now();
      state.radarIndex=index;
      state.radarLoadingFrame=false;
      slider.max=String(frames.length-1);
      slider.value=String(index);
      safeText($("wx4RadarTime"),radarLabel(frame)+" · "+(index+1)+"/"+frames.length);
      trimRadarCache();

      const pending=state.radarPendingIndex;
      state.radarPendingIndex=null;
      if(pending!==null && pending!==index){
        showRadarFrame(pending);
      }else if(state.radarPlaying){
        state.radarTimer=setTimeout(()=>showRadarFrame(state.radarIndex+1),550);
      }
    };
    const fallbackTimer=setTimeout(finish,6500);
    layer.once("load",finish);
    layer.once("tileerror",()=>{
      safeText($("wx4MapStatus"),"Some radar tiles could not be loaded");
    });
    layer.addTo(map);
  }


  async function loadRadarFrames(force){
    if(state.radarLoading) return state.radarLoadPromise;
    if(force && state.radarPlaying) stopRadar();
    if(!force && state.radarFrames.length && Date.now()-state.radarLoadedAt<8*60*1000){
      if(!state.radarLayer) showRadarFrame(state.radarIndex);
      return;
    }

    state.radarLoading=true;
    safeText($("wx4RadarTime"),"Loading radar frames…");
    state.radarLoadPromise=(async()=>{
      try{
        const response=await fetch("https://api.rainviewer.com/public/weather-maps.json",{cache:"no-store"});
        if(!response.ok) throw new Error("Radar feed returned "+response.status);
        const payload=await response.json();
        const frames=payload?.radar?.past;
        if(!payload.host || !Array.isArray(frames) || !frames.length){
          throw new Error("No recent radar frames are available.");
        }

        // Keep the newest seven frames to limit tile requests on the free API.
        state.radarHost=payload.host;
        state.radarFrames=frames.slice(-7);
        state.radarLoadedAt=Date.now();
        const slider=$("wx4RadarSlider");
        slider.min="0";
        slider.max=String(state.radarFrames.length-1);
        state.radarIndex=state.radarFrames.length-1;
        slider.value=String(state.radarIndex);

        Object.keys(state.radarLayerCache).forEach(key=>{
          const layer=state.radarLayerCache[key];
          if(state.radarMap && layer) state.radarMap.removeLayer(layer);
        });
        state.radarLayerCache={};
        state.radarLastUsed={};
        state.radarLayer=null;

        showRadarFrame(state.radarIndex);
        safeText($("wx4MapStatus"),"Recent radar history");
      }catch(error){
        safeText($("wx4RadarTime"),"Radar unavailable");
        safeText($("wx4MapStatus"),"Radar feed unavailable");
        safeText($("wx4MapHint"),"Try Refresh. The other weather event maps are independent.");
        console.warn("Weather radar:",error);
      }finally{
        state.radarLoading=false;
        state.radarLoadPromise=null;
      }
    })();
    return state.radarLoadPromise;
  }

  function setupRadar(map,data){
    const panel=$("wx4Radar");
    const tools=$("wx4MapTools");
    if(!panel || !tools || !map || !window.L) return;
    state.radarMap=map;
    tools.style.display="grid";

    if(state.mapView==="radar"){
      panel.style.display="flex";
      if(!state.radarFrames.length) loadRadarFrames(false);
      else if(Date.now()-state.radarLoadedAt>=8*60*1000) loadRadarFrames(true);
      else if(!state.radarLayer) showRadarFrame(state.radarIndex);
    }else{
      panel.style.display="none";
      stopRadar();
      if(state.radarLayer) state.radarLayer.setOpacity(0);
    }
  }

  function radarTimeChanged(){
    const slider=$("wx4RadarSlider");
    if(!slider || !state.radarFrames.length) return;
    stopRadar();
    showRadarFrame(Number(slider.value));
  }

  function playRadar(){
    if(state.radarPlaying){
      stopRadar();
      return;
    }
    if(!state.radarFrames.length){
      loadRadarFrames(true).then(()=>{
        if(state.radarFrames.length && state.mapView==="radar") playRadar();
      });
      return;
    }
    if(state.mapView!=="radar") selectMapView("radar");
    state.radarPlaying=true;
    safeText($("wx4RadarPlay"),"Pause");
    $("wx4RadarPlay")?.classList.add("active");
    if(state.radarIndex>=state.radarFrames.length-1) showRadarFrame(0);
    else showRadarFrame(state.radarIndex+1);
  }

  const MAP_VIEWS={
    rain:{label:"Rain",hint:"Current modelled precipitation across the visible map.",unit:"mm",field:"precipitation"},
    snow:{label:"Snow",hint:"Current modelled snowfall rate across the visible map.",unit:"cm/h",field:"snowfall"},
    wind:{label:"Wind gusts",hint:"Forecast wind-gust speed at each grid point.",unit:"km/h",field:"wind_gusts_10m"},
    temperature:{label:"Temperature",hint:"Current modelled air temperature across the visible map.",unit:"°",field:"temperature_2m"},
    clouds:{label:"Cloud cover",hint:"Current cloud-cover percentage across the visible map.",unit:"%",field:"cloud_cover"},
    storms:{label:"Thunderstorms",hint:"Grid points where the model reports thunderstorm conditions.",unit:"",field:"weather_code"},
    alerts:{label:"Official warnings",hint:"Official National Weather Service alerts affecting the map centre.",unit:"",field:"alerts"}
  };

  function clearEventLayers(){
    if(state.eventLayer && state.radarMap){
      state.radarMap.removeLayer(state.eventLayer);
      state.eventLayer=null;
    }
    if(state.alertLayer && state.radarMap){
      state.radarMap.removeLayer(state.alertLayer);
      state.alertLayer=null;
    }
  }

  function mapColor(mode,value,code){
    if(mode==="rain"){
      if(value<.2) return "#bfdbfe";
      if(value<1) return "#60a5fa";
      if(value<3) return "#2563eb";
      if(value<7) return "#7c3aed";
      return "#a21caf";
    }
    if(mode==="snow"){
      if(value<.1) return "#dbeafe";
      if(value<.5) return "#93c5fd";
      if(value<1.5) return "#38bdf8";
      return "#6366f1";
    }
    if(mode==="wind"){
      if(value<30) return "#86efac";
      if(value<45) return "#facc15";
      if(value<60) return "#fb923c";
      return "#ef4444";
    }
    if(mode==="temperature"){
      if(unit()==="F"){
        if(value<=14) return "#312e81";
        if(value<32) return "#2563eb";
        if(value<50) return "#38bdf8";
        if(value<68) return "#22c55e";
        if(value<82) return "#facc15";
        if(value<95) return "#f97316";
        return "#dc2626";
      }
      if(value<=-10) return "#312e81";
      if(value<0) return "#2563eb";
      if(value<10) return "#38bdf8";
      if(value<20) return "#22c55e";
      if(value<28) return "#facc15";
      if(value<35) return "#f97316";
      return "#dc2626";
    }
    if(mode==="clouds"){
      if(value<25) return "#e2e8f0";
      if(value<50) return "#94a3b8";
      if(value<75) return "#64748b";
      return "#334155";
    }
    if(mode==="storms") return code>=95 ? "#a855f7" : "#facc15";
    return "#64748b";
  }

  function mapValue(mode,current){
    if(mode==="storms") return Number(current.weather_code);
    return Number(current[MAP_VIEWS[mode].field]);
  }

  function shouldShowMapPoint(mode,value,code){
    if(!Number.isFinite(value)) return false;
    if(mode==="rain") return value>=.1;
    if(mode==="snow") return value>=.05;
    if(mode==="wind") return value>=25;
    if(mode==="clouds") return value>=15;
    if(mode==="storms") return code>=95 && code<=99;
    return true;
  }

  function renderMapLegend(mode){
    const legend=$("wx4MapLegend");
    if(!legend) return;
    legend.replaceChildren();
    if(mode==="radar"){
      const text=document.createElement("span");
      text.className="wx4-empty";
      text.textContent="Observed precipitation reflectivity. Radar history is limited to the frames currently published by RainViewer.";
      legend.appendChild(text);
      return;
    }
    if(mode==="alerts"){
      const text=document.createElement("span");
      text.className="wx4-empty";
      text.textContent="Polygons are official active NWS alerts. Select a polygon for alert details.";
      legend.appendChild(text);
      return;
    }
    if(mode==="storms"){
      const text=document.createElement("span");
      text.className="wx4-empty";
      text.textContent="Only grid points currently coded for thunderstorms are shown.";
      legend.appendChild(text);
      return;
    }
    const labels=mode==="rain"?["Light","Moderate","Heavy","Very heavy"]:
      mode==="snow"?["Trace","Light","Moderate","Heavy+"]:
      mode==="wind"?["25–30","30–45","45–60","60+ km/h"]:
      mode==="temperature"?(unit()==="F"?["≤14°F","14–32°F","32–50°F","50–68°F","68–82°F","82–95°F","95°F+"]:["≤-10°C","-10–0°C","0–10°C","10–20°C","20–28°C","28–35°C","35°C+"]):
      ["0–25%","25–50%","50–75%","75–100%"];
    const colors=mode==="rain"?["#60a5fa","#2563eb","#7c3aed","#a21caf"]:
      mode==="snow"?["#dbeafe","#93c5fd","#38bdf8","#6366f1"]:
      mode==="wind"?["#86efac","#facc15","#fb923c","#ef4444"]:
      mode==="temperature"?["#312e81","#2563eb","#38bdf8","#22c55e","#facc15","#f97316","#dc2626"]:
      ["#e2e8f0","#94a3b8","#64748b","#334155"];
    labels.forEach((label,index)=>{
      const item=document.createElement("span");
      item.className="wx4-legend-item";
      const dot=document.createElement("i");
      dot.style.background=colors[index];
      item.append(dot,document.createTextNode(label));
      legend.appendChild(item);
    });
  }

  function selectMapView(mode){
    if(!MAP_VIEWS[mode] && mode!=="radar") return;
    stopRadar();
    state.mapView=mode;
    document.querySelectorAll("[data-wx4-map]").forEach(button=>{
      button.classList.toggle("active",button.dataset.wx4Map===mode);
    });
    const radar=mode==="radar";
    $("wx4Radar").style.display=radar?"flex":"none";
    if(state.radarLayer) state.radarLayer.setOpacity(radar ? .78 : 0);
    if(radar){
      clearEventLayers();
      safeText($("wx4MapStatus"),"Radar history");
      safeText($("wx4MapHint"),"Observed precipitation radar. Choose Play to animate the available frames.");
      renderMapLegend("radar");
      if(state.radarFrames.length){
        if(!state.radarLayer) showRadarFrame(state.radarIndex);
        else state.radarLayer.setOpacity(.78);
      }else loadRadarFrames(false);
    }else{
      clearEventLayers();
      if(state.radarLayer) state.radarLayer.setOpacity(0);
      safeText($("wx4MapHint"),MAP_VIEWS[mode].hint);
      safeText($("wx4MapStatus"),MAP_VIEWS[mode].label+" view");
      renderMapLegend(mode);
      renderSelectedMapView();
    }
  }

  function gridCoordinates(map){
    const bounds=map.getBounds();
    const south=Math.max(-80,bounds.getSouth());
    const north=Math.min(80,bounds.getNorth());
    const west=bounds.getWest();
    const east=bounds.getEast();
    const rows=7,columns=9,points=[];
    for(let row=0;row<rows;row++){
      for(let column=0;column<columns;column++){
        const lat=south+(north-south)*(row+.5)/rows;
        const lon=west+(east-west)*(column+.5)/columns;
        points.push({lat,lon});
      }
    }
    return points;
  }

  function showGridValues(map,points,results,mode,requestId){
    if(requestId!==state.mapRequest || state.mapView!==mode || map!==state.radarMap) return;
    clearEventLayers();
    const meta=MAP_VIEWS[mode];
    const layer=L.layerGroup();
    let shown=0;
    const rows=Array.isArray(results)?results:[results];
    points.forEach((point,index)=>{
      const current=rows[index]?.current;
      if(!current) return;
      const code=Number(current.weather_code);
      const value=mapValue(mode,current);
      if(!shouldShowMapPoint(mode,value,code)) return;
      const color=mapColor(mode,value,code);
      const display=mode==="temperature"?Math.round(value)+"°"+unit():
        mode==="clouds"?Math.round(value)+"%":
        mode==="storms"?"Thunderstorm":
        number(value,mode==="rain"||mode==="snow"?1:0)+" "+meta.unit;
      const marker=L.circleMarker([point.lat,point.lon],{
        radius:17,
        color:color,
        weight:1,
        opacity:.9,
        fillColor:color,
        fillOpacity:mode==="temperature"?.58:.46
      });
      marker.bindPopup("<strong>"+meta.label+"</strong><br>"+display);
      marker.addTo(layer);
      shown++;
    });
    layer.addTo(map);
    state.eventLayer=layer;
    safeText($("wx4MapStatus"),shown+" grid points · "+meta.label);
    if(!shown && mode!=="temperature"){
      safeText($("wx4MapStatus"),"No "+meta.label.toLowerCase()+" in this view");
    }
  }

  async function loadAlertsLayer(map,requestId){
    try{
      const center=map.getCenter();
      const url="https://api.weather.gov/alerts/active?point="+center.lat.toFixed(4)+","+center.lng.toFixed(4);
      const response=await fetch(url,{headers:{Accept:"application/geo+json"}});
      if(!response.ok) throw new Error("NWS returned "+response.status);
      const data=await response.json();
      if(requestId!==state.mapRequest || state.mapView!=="alerts") return;
      const features=(data.features||[]).filter(feature=>feature.geometry);
      clearEventLayers();
      if(!features.length){
        safeText($("wx4MapStatus"),"No mapped active NWS alerts at map centre");
        return;
      }
      const layer=L.geoJSON(features,{
        style:feature=>{
          const severity=String(feature.properties?.severity||"").toLowerCase();
          const color=severity==="extreme"?"#dc2626":severity==="severe"?"#f97316":severity==="moderate"?"#eab308":"#64748b";
          return {color,weight:2,fillColor:color,fillOpacity:.16};
        },
        onEachFeature:(feature,marker)=>{
          const p=feature.properties||{};
          const title=String(p.event||"Weather alert").replace(/[<>]/g,"");
          const headline=String(p.headline||p.description||"").slice(0,700).replace(/[<>]/g,"");
          marker.bindPopup("<strong>"+title+"</strong><br>"+headline);
        }
      }).addTo(map);
      state.alertLayer=layer;
      safeText($("wx4MapStatus"),features.length+" active alert areas");
    }catch(error){
      if(requestId!==state.mapRequest) return;
      safeText($("wx4MapStatus"),"Alert map unavailable");
      console.warn("Weather alert map:",error);
    }
  }

  async function renderSelectedMapView(){
    const map=state.radarMap;
    const data=state.data;
    const mode=state.mapView;
    if(!map || !data || mode==="radar") return;
    const requestId=++state.mapRequest;
    if(mode==="alerts"){
      if(!nwsCovers(map.getCenter().lat,map.getCenter().lng)){
        clearEventLayers();
        safeText($("wx4MapStatus"),"Official NWS map alerts are available for U.S. coverage areas.");
        return;
      }
      safeText($("wx4MapStatus"),"Loading official alerts…");
      await loadAlertsLayer(map,requestId);
      return;
    }

    const points=gridCoordinates(map);
    const latitudes=points.map(point=>point.lat.toFixed(3)).join(",");
    const longitudes=points.map(point=>point.lon.toFixed(3)).join(",");
    const variables="temperature_2m,precipitation,snowfall,wind_gusts_10m,cloud_cover,weather_code";
    const tempUnit=unit()==="F"?"fahrenheit":"celsius";
    const url="https://api.open-meteo.com/v1/forecast?latitude="+latitudes+
      "&longitude="+longitudes+"&current="+variables+"&temperature_unit="+tempUnit+"&wind_speed_unit=kmh&timezone=auto";
    safeText($("wx4MapStatus"),"Loading "+MAP_VIEWS[mode].label.toLowerCase()+" grid…");
    try{
      const response=await fetch(url,{cache:"no-store"});
      if(!response.ok) throw new Error("Weather grid returned "+response.status);
      const result=await response.json();
      showGridValues(map,points,result,mode,requestId);
    }catch(error){
      if(requestId!==state.mapRequest) return;
      safeText($("wx4MapStatus"),"Map layer unavailable");
      console.warn("Weather event map:",error);
    }
  }

  function mapMoved(){
    if(state.mapView==="radar") return;
    if(state.mapView==="alerts" && !nwsCovers(state.radarMap.getCenter().lat,state.radarMap.getCenter().lng)){
      state.mapRequest++;
      clearEventLayers();
      safeText($("wx4MapStatus"),"Official NWS map alerts are not available in this area.");
      return;
    }
    clearTimeout(state.mapMoveTimer);
    state.mapMoveTimer=setTimeout(renderSelectedMapView,500);
  }

  function update(data){
    if(!data || !data.current || !data.hourly) return;
    state.data=data;
    safeText($("wx4Updated"),"Updated " + new Date().toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}));
    makeBrief(data);
    renderChart();
    loadAir(data);
    loadAlerts(data);
    renderPlaces();
    if(window.weatherMap){
      setupRadar(window.weatherMap,data);
      if(state.mapView!=="radar") renderSelectedMapView();
    }
  }

  const originalRender = window.renderAll;
  if(typeof originalRender === "function"){
    window.renderAll = function(data){
      const result=originalRender(data);
      update(data);
      return result;
    };
  }

  document.addEventListener("360-weather-map-ready",event=>{
    const map=event.detail?.map;
    if(state.data) setupRadar(map,state.data);
    if(map && !state.mapEventsBound){
      state.mapEventsBound=true;
      map.on("moveend",mapMoved);
    }
  });

  $("wx4Refresh")?.addEventListener("click",()=>{
    if(state.data && typeof window.loadCity === "function") window.loadCity(state.data._cityName);
  });
  $("wx4SavePlace")?.addEventListener("click",saveCurrentPlace);
  $("wx4RadarPlay")?.addEventListener("click",playRadar);
  $("wx4RadarRefresh")?.addEventListener("click",()=>{
    stopRadar();
    loadRadarFrames(true);
  });
  $("wx4RadarPrev")?.addEventListener("click",()=>{
    stopRadar();
    if(state.radarFrames.length) showRadarFrame(state.radarIndex-1);
  });
  $("wx4RadarNext")?.addEventListener("click",()=>{
    stopRadar();
    if(state.radarFrames.length) showRadarFrame(state.radarIndex+1);
  });
  $("wx4RadarSlider")?.addEventListener("input",radarTimeChanged);
  document.querySelectorAll("[data-wx4-map]").forEach(button=>{
    button.addEventListener("click",()=>selectMapView(button.dataset.wx4Map));
  });
  document.querySelectorAll("[data-wx4-metric]").forEach(button=>{
    button.addEventListener("click",()=>{
      state.metric=button.dataset.wx4Metric;
      document.querySelectorAll("[data-wx4-metric]").forEach(item=>item.classList.toggle("active",item===button));
      renderChart();
    });
  });
  window.addEventListener("resize",()=>{ if(state.data) renderChart(); });
  renderPlaces();
})();
