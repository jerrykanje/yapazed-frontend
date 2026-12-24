const beds=['Bedrooms','Bathrooms'], wear=['Type','For','Size','Brand','Colour','Condition'], car=['Make','Model','Year','Transmission','Fuel']
export const CATS=[
['rent','House for Rent',[...beds,'Furnished','Parking','Water','Electricity','Deposit']],
['room','Room to Rent',['Single or shared','Bathroom','Furnished','Water and power']],
['buy','House to Buy',[...beds,'Plot size','Parking','Title deed']],
['landrent','Land for Rent',['Size','Use','Title status','Water and road access','Rent period']],
['landbuy','Land to Buy',['Size','Use','Title status','Water and road access']],
['carrent','Cars for Rent',[...car,'Seats','With driver']],
['carbuy','Cars to Buy',[...car,'Mileage','Engine size','Exterior colour','Interior colour','Condition']],
['clothes','Clothes',wear],['shoes','Shoes',wear],
['electronics','Electronics',['Type','Brand','Model','Specifications','Condition','Warranty']],
['garden','Garden',['Item type','Material','Size','Condition']],
['jewellery','Jewellery',['Type','Material','Size','Condition']]]
const who=['Ladies','Men','Kids','Unisex']
export const OPTIONS={clothes:{Type:['T-shirt','Shirt','Jeans','Trousers','Dress','Skirt','Jacket','Suit','Shorts','Other'],For:who},
shoes:{Type:['Sneakers','Formal shoes','Heels','Boots','Sandals','School shoes','Other'],For:who},
electronics:{Type:['Phone','Laptop','TV','Fridge','Stove','Speaker','Other']}}
const P='Search by town or area'
export const HINT={rent:P,room:P,buy:P,landrent:P,landbuy:P,carrent:'Search by make, model or area',carbuy:'Search by make, model or area',clothes:'Search jeans, ladies, kids…',shoes:'Search sneakers, men, kids…',electronics:'Search phone, laptop, brand…',garden:'Search garden items…',jewellery:'Search rings, necklaces…'}
const same={women:'ladies',woman:'ladies',womens:'ladies',lady:'ladies',children:'kids',child:'kids'}
const words=t=>t.toLowerCase().replace(/['’]/g,'').replace(/\bt[\s-]?shirt/g,'tshirt').split(/[^a-z0-9]+/).filter(Boolean).map(w=>same[w]||w).map(w=>w.length>3?w.replace(/s$/,''):w)
export const matches=(l,q)=>{const hay=words([l.title,l.desc,l.area,l.town,l.address,l.street,...Object.values(l.info||{})].filter(Boolean).join(' '));return words(q).every(w=>hay.some(h=>h.startsWith(w)))}
export const DELIVERABLE=['clothes','shoes','electronics','garden','jewellery']
