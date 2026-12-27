const rating=require('../../utils/rating');
const blank=()=>({phase:'loading',count:0,averageText:'—',mine:0,selected:0,errorText:'',savedText:''});
Component({
  properties:{catId:{type:String,value:''}},
  data:Object.assign({stars:[1,2,3,4,5]},blank()),
  observers:{catId(id){if(this._alive&&id!==this._cat)this.open(id);}},
  lifetimes:{
    attached(){this._alive=true;this._seq=0;this.open(this.properties.catId);},
    detached(){this._alive=false;++this._seq;}
  },
  pageLifetimes:{
    hide(){this._away=true;},
    show(){
      if(!this._away)return;this._away=false;
      if(this._alive&&this.data.phase==='ready'&&this.data.mine===this.data.selected)this.reload();
    }
  },
  methods:{
    open(id){
      this._cat=id;++this._seq;this.setData(blank());return this.read(false);
    },
    current(seq,id){return this._alive&&this._seq===seq&&this._cat===id;},
    reload(){
      if(!this._alive||this.data.phase==='saving'||this.data.phase==='loading')return;
      return this.read(this.data.selected>0&&this.data.selected!==this.data.mine);
    },
    async read(preserveDraft){
      const seq=++this._seq,id=this._cat,draft=preserveDraft?this.data.selected:0;
      this.setData({phase:'loading',errorText:'',savedText:''});
      try{
        const info=await rating.request(getApp(),'get',id);
        if(this.current(seq,id))this.setData(Object.assign({},info,{selected:draft||info.mine,phase:'ready'}));
      }catch(e){
        if(this.current(seq,id))this.setData({phase:'error',errorText:rating.message(e.code,false)});
      }
    },
    pick(e){
      if(!this._alive||this.data.phase!=='ready')return;
      const n=Number(e.currentTarget.dataset.n);
      if(rating.isScore(n))this.setData({selected:n,savedText:'',errorText:''});
    },
    async submit(){
      const n=this.data.selected;
      if(!this._alive||this.data.phase!=='ready'||!rating.isScore(n)||this.data.mine===n)return;
      const seq=++this._seq,id=this._cat;
      this.setData({phase:'saving',errorText:'',savedText:''});
      try{
        const info=await rating.request(getApp(),'rate',id,n);
        if(this.current(seq,id))this.setData(Object.assign({},info,{phase:'ready',selected:info.mine,savedText:'已保存'}));
      }catch(e){
        if(this.current(seq,id))this.setData({phase:'ready',errorText:rating.message(e.code,true)});
      }
    }
  }
});
