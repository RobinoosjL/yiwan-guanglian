import{r as n,N as c,t as C,B as d,u as I}from"./main-wgZWorMv.js";const S={watchlist_strip:{id:"watchlist_strip",defaultSize:{width:180,height:76},minSize:{width:120,height:32},maxSize:{width:320,height:360},stockCapacity:"multi",maxFieldsCount:3},security_orb:{id:"security_orb",defaultSize:{width:88,height:88},minSize:{width:72,height:72},maxSize:{width:128,height:128},stockCapacity:"single",maxFieldsCount:3},system_monitor:{id:"system_monitor",defaultSize:{width:220,height:140},minSize:{width:180,height:100},maxSize:{width:360,height:400},stockCapacity:"multi",maxFieldsCount:3},desktop_pet:{id:"desktop_pet",defaultSize:{width:112,height:148},minSize:{width:96,height:128},maxSize:{width:200,height:260},stockCapacity:"single"}},_=e=>e==="watchlist_strip"||e==="security_orb"||e==="system_monitor"||e==="desktop_pet";function N(e){return S[_(e)?e:"security_orb"]}/**
 * @license lucide-react v0.378.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const E=e=>e.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase(),u=(...e)=>e.filter((t,i,s)=>!!t&&s.indexOf(t)===i).join(" ");/**
 * @license lucide-react v0.378.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */var k={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round"};/**
 * @license lucide-react v0.378.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const T=n.forwardRef(({color:e="currentColor",size:t=24,strokeWidth:i=2,absoluteStrokeWidth:s,className:a="",children:o,iconNode:h,...f},b)=>n.createElement("svg",{ref:b,...k,width:t,height:t,stroke:e,strokeWidth:s?Number(i)*24/Number(t):i,className:u("lucide",a),...f},[...h.map(([w,y])=>n.createElement(w,y)),...Array.isArray(o)?o:[o]]));/**
 * @license lucide-react v0.378.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=(e,t)=>{const i=n.forwardRef(({className:s,...a},o)=>n.createElement(T,{ref:o,iconNode:t,className:u(`lucide-${E(e)}`,s),...a}));return i.displayName=`${e}`,i};/**
 * @license lucide-react v0.378.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const F=x("X",[["path",{d:"M18 6 6 18",key:"1bl5f8"}],["path",{d:"m6 6 12 12",key:"d8bk6v"}]]),R=[{id:"code",label:"股票代码",defaultVisible:!0},{id:"price",label:"当前价格",defaultVisible:!0},{id:"changePct",label:"涨跌幅"},{id:"changeAmount",label:"涨跌额",defaultVisible:!0},{id:"bid1",label:"买一价"},{id:"ask1",label:"卖一价"},{id:"bid1Volume",label:"买一量"},{id:"ask1Volume",label:"卖一量"}],l="/assets/feather-companion-Bxup6Oln.png",g="/assets/robot-companion-CO21mJzm.png",p="/assets/geometric-companion-DGBMfw02.png",D=[{id:"feather",name:"羽毛",image:l},{id:"robot",name:"机器人",image:g},{id:"geometric",name:"极简几何吉祥物",image:p}],j={feather:l,robot:g,geometric:p},L="floating-pets",O=["png","jpg","jpeg","webp"],m=e=>e.startsWith(`${L}/`)&&!e.includes("..")&&!e.includes("\\"),z=e=>{var i;const t=((i=e.split(".").pop())==null?void 0:i.toLowerCase())||"";return O.includes(t)?t:""},r=new Map;function B(e){return!e||!m(e)?null:r.get(e)||null}async function M(){if(!c.isTauri())throw new Error("自定义宠物图片仅支持桌面应用");return await c.importPetImage()}async function $(e){if(!e||!m(e)||!c.isTauri())return null;const t=r.get(e);if(t)return t;const i=await C(e,{baseDir:d.AppData}),s=z(e),a=s==="jpg"||s==="jpeg"?"image/jpeg":`image/${s}`,o=URL.createObjectURL(new Blob([i],{type:a}));return r.set(e,o),o}async function G(e){if(!e||!m(e)||!c.isTauri())return;const t=r.get(e);if(t){try{URL.revokeObjectURL(t)}catch{}r.delete(e)}await I(e,{baseDir:d.AppData})}export{R as C,S as F,j as P,F as X,N as a,D as b,x as c,M as d,B as g,_ as i,$ as l,G as r};
