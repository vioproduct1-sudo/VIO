import {build} from 'esbuild';
import {transformAsync} from '@babel/core';
import presetEnv from '@babel/preset-env';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const xmlcharsPatterns = {
 name: 'xmlchars-legacy-regexp',
 setup(build) {
  build.onLoad({filter: /[\\/]xmlchars[\\/].*\.js$/}, async ({path}) => {
   const source = await readFile(path, 'utf8');
   const expressions = require(path);
   const contents = source.replace(
    /^(exports\.([A-Z_]+_RE)\s*=\s*)new RegExp\([^\r\n]*\);$/gm,
    (line, assignment, name) => expressions[name] instanceof RegExp ? assignment + expressions[name].toString() + ';' : line
   );
   return {contents, loader: 'js'};
  });
 }
};

export async function legacyBundle(options){
 // Babel can lower Unicode regex literals, but not xmlchars' runtime constructors.
 // Leave object spread to Babel so esbuild does not capture descriptors
 // before core-js has installed Object.getOwnPropertyDescriptors.
 const result=await build({...options,plugins:[...(options.plugins||[]),xmlcharsPatterns],bundle:true,write:false,target:'esnext',format:'iife',minify:false});
 const transformed=await transformAsync(result.outputFiles[0].text,{babelrc:false,configFile:false,presets:[[presetEnv,{targets:{ie:'11'},modules:false}]],comments:false,compact:true});
 return transformed.code;
}
