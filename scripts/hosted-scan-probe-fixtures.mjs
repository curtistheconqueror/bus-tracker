import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {deflateSync,crc32} from "node:zlib";

// Fixed-width bitmap font keeps the PNGs portable and independent of host fonts.
const font={
 "0":"0e11131519110e","1":"040c040404040e","2":"0e11010204081f","3":"1e01010601111e",
 "4":"02060a121f0202","5":"1f101e0101110e","6":"0608101e11110e","7":"1f010204080808",
 "8":"0e11110e11110e","9":"0e11110f01020c","-":"0000001f000000"," ":"00000000000000",
 A:"0e11111f111111",B:"1e11111e11111e",C:"0f10101010100f",D:"1e11111111111e",
 E:"1f10101e10101f",F:"1f10101e101010",G:"0e11101711110f",H:"1111111f111111",
 I:"0e04040404040e",J:"0702020212120c",K:"11121418141211",L:"1010101010101f",
 M:"111b1515111111",N:"11191513111111",O:"0e11111111110e",P:"1e11111e101010",
 Q:"0e11111115120d",R:"1e11111e141211",S:"0f10100e01011e",T:"1f040404040404",
 U:"1111111111110e",V:"11111111110a04",W:"11111115151b11",X:"11110a040a1111",
 Y:"11110a04040404",Z:"1f01020408101f",
};

export const sheets=[
 {lines:[["01","99011","BRAKE WARNING","JD"],["02","99012","DOOR STUCK","MK"],["03","99018","NO START",""]],crossOut:true},
 {lines:[["04","99023","A-21",""],["05","99024","ABS WARNING","QA"],["06","","",""]],crossOut:false},
];

function chunk(name,data){
 const kind=Buffer.from(name),size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([kind,data])));
 return Buffer.concat([size,kind,data,crc]);
}

export function fixturePng(index){
 const {lines,crossOut}=sheets[index];
 const width=720,height=244,stride=width+1;
 const pixels=Buffer.alloc(height*stride,255);
 for(let y=0;y<height;y++)pixels[y*stride]=0;
 const box=(x,y,w,h,value=24)=>{
  for(let row=y;row<y+h;row++)pixels.fill(value,row*stride+x+1,row*stride+x+1+w);
 };
 const label=(value,x,y,scale=3)=>{
  for(const [column,char] of [...value].entries()){
   const glyph=Buffer.from(font[char],"hex");
   for(const [row,bits] of glyph.entries())for(let bit=0;bit<5;bit++){
    if(bits&(16>>bit))box(x+(column*6+bit)*scale,y+row*scale,scale,scale);
   }
  }
 };
 label("VEHICLE DOWN SHEET",14,12,4);
 label("SYNTHETIC TEST - PAGE "+(index+1),14,52);
 const columns=[22,104,226,459];
 ["LINE","BUS NO","REASON DOWN","MECHANIC"].forEach((word,i)=>label(word,columns[i],91));
 for(const y of [82,119,153,187,221])box(12,y,650,2,130);
 for(const x of [12,92,210,445,660])box(x,82,2,141,130);
 lines.forEach((line,i)=>line.forEach((word,j)=>label(word,columns[j],126+i*34)));
 if(crossOut)box(101,204,310,3,36);
 const header=Buffer.alloc(13);
 header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;
 return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),
  chunk("IDAT",deflateSync(pixels,{level:0})),chunk("IEND",Buffer.alloc(0))]);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const directory=resolve(process.argv[2]??".");
 await mkdir(directory,{recursive:true});
 for(const index of sheets.keys()){
  const image=fixturePng(index),filename="hosted-scan-probe-"+(index+1)+".png";
  await writeFile(join(directory,filename),image,{flag:"wx"});
  console.log(filename,createHash("sha256").update(image).digest("hex"));
 }
}
