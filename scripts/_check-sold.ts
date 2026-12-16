import { PLAYERS } from "../src/data/players";
const sold = ["Matheesha Pathirana","Ben Stokes","Trent Boult","Deepak Chahar","Shai Hope","Akash Deep","Tushar Deshpande","Avesh Khan","Anrich Nortje","Shimron Hetmyer","Nathan Smith","Jaydev Unadkat"];
const unsold = ["Mayank Agarwal","Connor Esterhuizen","Dian Forrester","Arab Gul","Deepak Hooda","Sineth Jayawardena","Karun Nair","Shamar Springer","Rahul Tripathi","Duan Jansen","Maheesh Theekshana","Allah Mohammad Ghazanfar","Devon Conway","Rahmanullah Gurbaz","Rachin Ravindra","Mujeeb Ur Rahman"];
for (const name of sold) {
  const p = PLAYERS.find(x => x.name === name);
  console.log("SOLD", name, p ? {id:p.id, team:p.team, status:p.status, price:p.price, country:p.country, role:p.role, onAuctionList:p.onAuctionList, capped:p.capped, set:p.set, setCode:p.setCode, prevTeam:p.prevTeam, note:p.note} : "NOT FOUND");
}
for (const name of unsold) {
  const p = PLAYERS.find(x => x.name === name);
  console.log("UNSOLD", name, p ? {id:p.id, team:p.team, status:p.status, price:p.price, country:p.country, onAuctionList:p.onAuctionList, prevTeam:p.prevTeam} : "NOT FOUND");
}
