// Display identity only. Widget values are never a market-data adapter.
const exchanges={XETRA:'XETR',F:'FWB',PA:'EURONEXT',AS:'EURONEXT',SW:'SIX',MI:'MIL',LSE:'LSE',KO:'KRX',KQ:'KRX',SHE:'SZSE',SHG:'SSE',HK:'HKEX',TO:'TSX'};
export function externalChartSymbol(asset){
 const m=/^([A-Z0-9_^+\-]+)\.([A-Z0-9]+)$/.exec(asset?.symbol||'');
 return m&&exchanges[m[2]]?exchanges[m[2]]+':'+m[1]:'';
}
export function validWidgetSymbol(value){
 return typeof value==='string'&&/^[A-Z0-9_]{2,20}:[A-Z0-9._^+\-]{1,30}$/.test(value)&&! /^(US|XETRA):/.test(value);
}
// TradingView's public widget market list distinguishes EOD from delayed/intraday feeds.
export const widgetEodOnly=symbol=>/^(XETR|FWB|SIX|MIL|BER|DUS|HAM|HAN|MUN):/.test(symbol||'');
export const widgetDataNote=symbol=>widgetEodOnly(symbol)?'Tageskurse (EOD) · keine Echtzeitkurse':'Kurszeit und mögliche Verzögerung im Widget beachten';
export function validIsin(value){
 if(!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(value||''))return false;
 const digits=[...value].map(c=>/[A-Z]/.test(c)?String(c.charCodeAt(0)-55):c).join('');let sum=0;
 for(let i=digits.length-1,n=0;i>=0;i--,n++){let v=Number(digits[i])*(n%2?2:1);sum+=v>9?v-9:v;}return sum%10===0;
}
export const gettexChartSymbol=asset=>asset?.currency==='EUR'&&/^[A-Z0-9_^+\-]+\.[A-Z0-9]+$/.test(asset.symbol||'')?'GETTEX:'+asset.symbol.slice(0,asset.symbol.lastIndexOf('.')):'';
export function validateChartDisplay(asset,body){
 const symbol=String(body?.symbol||'').trim().toUpperCase();
 if(body?.confirmed!==true||!validWidgetSymbol(symbol))throw Error('TradingView-Kennung und Handelsplatz bestätigen, z. B. XETR:SDF.');
 const expected=externalChartSymbol(asset).split(':')[0];
 const alternate=body?.venue==='gettex',isin=String(body?.isin||'').trim().toUpperCase(),known=asset?.config?.isin||'';
 if(alternate){
  if(!symbol.startsWith('GETTEX:')||asset?.currency!=='EUR'||!validIsin(isin)||known&&known!==isin)throw Error('gettex-Anzeige: gleiche gültige ISIN und EUR bestätigen. Keine automatische Umrechnung oder andere Aktiengattung.');
 }else if(expected&&symbol.split(':')[0]!==expected)throw Error('Der Chart-Handelsplatz passt nicht zur gespeicherten Notierung. Erwartet: '+expected+'.');
 if(!asset?.symbol||!asset?.currency)throw Error('Wertpapier und Notierungswährung fehlen.');
 if(asset.symbol.endsWith('.XETRA')&&asset.currency!=='EUR')throw Error('Die Xetra-Notierung muss als EUR-Notierung geprüft werden.');
 if(asset.symbol.endsWith('.US')&&(!/^(NASDAQ|NYSE|AMEX|ARCA|NYSEARCA|BATS|OTC|OTCMKTS):/.test(symbol)||asset.currency!=='USD'))throw Error('Für die US-Notierung eine konkrete US-Börse und USD bestätigen.');
 return {provider:'tradingview',symbol,confirmed:true,asset_symbol:asset.symbol,currency:asset.currency,...(alternate?{venue:'gettex',isin}: {})};
}
export function savedChartDisplay(asset){
 const value=asset?.chart_display;
 if(value?.provider!=='tradingview'||value.asset_symbol!==asset.symbol||value.currency!==asset.currency)return null;
 try{return validateChartDisplay(asset,value);}catch{return null;}
}
