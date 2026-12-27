'use strict'
const {posterController}=require('../../utils/carePoster'),api=require('../../utils/campusContent')
Component({
 data:{src:'',visible:false},lifetimes:{attached(){this._popup=posterController(()=>getApp(),async()=>{const {settings:s}=await api.read();return {posterEnabled:s.posterEnabled,posterUrl:s.posterImage}},v=>this.setData(v));this._popup.open()},detached(){if(this._popup)this._popup.close()}},
 pageLifetimes:{hide(){if(this._popup)this._popup.close()},show(){if(this._popup)this._popup.open()}},
 methods:{readyImage(){this._popup.loaded()},failedImage(){this._popup.failed()},closePoster(){this._popup.close()},noop(){}}
})
