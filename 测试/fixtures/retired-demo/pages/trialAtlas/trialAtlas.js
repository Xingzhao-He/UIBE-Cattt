const {makeClient}=require('../../utils/trialAtlasClient')
const {makePage}=require('./model')
Page(makePage(makeClient(()=>wx),()=>wx))
