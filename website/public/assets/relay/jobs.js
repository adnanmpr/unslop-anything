
const jobs=[
[1078,'Bloom Market','Soho','Nina Park','08:30',0,true],
[1079,'Cedar Books','Mayfair','Tom Reed','09:00',0,true],
[1080,'Borough Coffee','Borough','Maya Cole','10:00',47,false],
[1081,'Arc Studio','Angel','Leo Price','10:15',18,false],
[1082,'Finch Bakery','Shoreditch','Sam Diaz','11:30',0,false],
[1083,'East End Works','Whitechapel','Ida Evans','11:45',0,false],
[1084,'Kite Press','Clerkenwell','Ben Wood','12:00',0,false],
[1085,'Oak & Rye','Chelsea','Ava Lane','09:15',0,true]
].map(([id, name, area, driver, due, delay, done], i) => {
  const [hours, minutes] = due.split(':').map(Number)
  const arrival = (hours * 60 + minutes + delay) % 1440
  const eta = [Math.floor(arrival / 60), arrival % 60].map(n => String(n).padStart(2, '0')).join(':')
  return { id, name, area, driver, due, delay, done, eta,
    status: done ? 'Delivered' : delay ? 'Late' : 'On time',
    phone: '+44 7700 90010' + i }
})
