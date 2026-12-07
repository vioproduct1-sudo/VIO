export const seniorCategory='Пенсионерам';

const order=[
 'Первый канал','Россия 1','НТВ','ТВ Центр','Пятый канал','ОТР','Мир',
 'Россия К','Россия 24','Мир 24','Звезда','Домашний','Мосфильм. Золотая коллекция',
 'Любимое Кино','Победа','Ретро','Ностальгия','Время','История','Усадьба','Здоровое ТВ',
 'СПАС','Союз','Еда','Кухня','Animal Planet','Живая Планета','Моя Планета'
];
const normalize=name=>name.toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/ sd$/,'');
const highDefinition=/(?:^|[^a-z0-9])(?:hd|fhd|uhd|4k|8k|hevc)(?:[^a-z0-9]|$)/i;

export function seniorChannels(channels){
 const byName=new Map();
 for(const channel of channels){
  if(highDefinition.test(channel.name))continue;
  const name=normalize(channel.name);
  if(!byName.has(name))byName.set(name,channel);
 }
 return order.map(name=>byName.get(normalize(name))).filter(Boolean);
}
