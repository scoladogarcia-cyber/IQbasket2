/** Read-only server-authorized history shared by both individual dashboards. */
export class IndividualProgressService{
 constructor(client){this.client=client;}
 async load(playerId,mode){
  if(!playerId||!["PLAYERS","FAMILIES"].includes(mode))throw Error("INDIVIDUAL_PROGRESS_DENIED");
  const {data,error}=await this.client.rpc("iq_v94_individual_progress",{p_player_id:playerId,p_mode:mode});
  if(error)throw error;
  if(data?.allowed!==true||!Array.isArray(data.seasons)||!Array.isArray(data.games)||!Array.isArray(data.training))throw Error("INDIVIDUAL_PROGRESS_INVALID");
  return data;
 }
}
