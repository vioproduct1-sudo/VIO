import messages from '../locales/vio-ui.json' with {type:'json'};

export const languageKey='vio.interfaceLanguage';
export const languages={en:'English',ru:'Русский',et:'Eesti',uk:'Українська'};
const columns={en:1,ru:0,et:2,uk:3};
const dictionary=new Map(messages.map(row=>[row[0],row]));
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const templates=messages.filter(row=>/\{\d+\}/.test(row[0])).map(row=>{
 const parameters=[];
 const body=row[0].split(/(\{\d+\})/).map(piece=>{
  if(!/^\{\d+\}$/.test(piece))return escape(piece);
  parameters.push(Number(piece.slice(1,-1)));
  return '(.+?)';
 }).join('');
 return {row,parameters,pattern:new RegExp('^'+body+'$')};
});

export function validLanguage(value){return typeof value==='string'&&Object.prototype.hasOwnProperty.call(languages,value);}

export function translate(language,source,...args){
 if(typeof source!=='string')return source;
 const column=validLanguage(language)?columns[language]:columns.en;
 const exact=dictionary.get(source);
 if(exact)return exact[column].replace(/\{(\d+)\}/g,(match,index)=>args[index]??match);
 if(!column||args.length)return source;
 const marker=/^([☐☑] )/.exec(source);
 const checked=marker?.[1]||'';
 const label=checked?source.slice(checked.length):source;
 if(checked&&dictionary.has(label))return checked+dictionary.get(label)[column];
 for(const {row,parameters,pattern} of templates){
  const found=pattern.exec(label);
  if(!found)continue;
  const values=[];
  parameters.forEach((value,index)=>{values[value]=found[index+1];});
  return checked+row[column].replace(/\{(\d+)\}/g,(match,index)=>{
   const value=values[index]??match;
   return dictionary.get(value)?.[column]??value;
  });
 }
 return source;
}
