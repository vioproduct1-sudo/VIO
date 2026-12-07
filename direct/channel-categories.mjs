export const adultCategory='Взрослые 18+';
const adultGroup=/(?:18\s*\+|\+\s*18|🔞|взросл|доросл|эрот|ерот|порно|erotik|erotic|adult|\bxxx\b|\bsex\b)/i;
const adultName=/(?:18\s*\+|\+\s*18|🔞)/;

export function categoryGroup(group,name=''){
 if(adultGroup.test(group)||adultName.test(name))return adultCategory;
 return String(group??'').trim()||'Общие';
}

export function canShowCategory(group,selected,hidden,adultEnabled){
 if(group===adultCategory)return adultEnabled&&selected===adultCategory;
 return selected!==adultCategory&&!hidden.includes(group);
}
