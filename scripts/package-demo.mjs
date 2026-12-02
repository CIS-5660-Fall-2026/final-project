import {mkdir,copyFile,readdir} from "node:fs/promises";
const source=new URL("../docs/final-submission/",import.meta.url);
const target=new URL("../dist/gallery/",import.meta.url);
await mkdir(target,{recursive:true});
for(const name of await readdir(source)){
  if(name==="gallery.html")await copyFile(new URL(name,source),new URL("index.html",target));
  else if(/^(map-|roles-).+\.(svg|png|json)$/.test(name)||["interface.png","playtest.png","walkthrough.webm"].includes(name))
    await copyFile(new URL(name,source),new URL(name,target));
}
console.log("Packaged final gallery at dist/gallery/ (source and historical audits stay in the repository).");
