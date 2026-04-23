// app.js - 学习助手小程序
App({
  globalData: {
    userInfo: null,
    openid: null,
    cloudEnv: 'cloud1-2g4yu287ab5671c0'
  },

  onLaunch: function() {
    // 1. 初始化云开发环境
    try {
      wx.cloud.init({
        env: this.globalData.cloudEnv,
        traceUser: true
      });
      console.log('云开发环境初始化成功');
    } catch (e) {
      console.error('云开发环境初始化失败:', e);
    }
    
    // 2. 获取用户OpenID
    this.getUserOpenId();
    
    // 3. 尝试从缓存加载用户信息
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) {
      this.globalData.userInfo = userInfo;
      console.log('从缓存加载用户信息');
    }
  },
  
  // 获取用户OpenID
  getUserOpenId: function() {
    const cachedOpenid = wx.getStorageSync('openid');
    if (cachedOpenid) {
      this.globalData.openid = cachedOpenid;
      return;
    }
    
    wx.cloud.callFunction({
      name: 'login',
      success: res => {
        const openid = res.result.openid;
        this.globalData.openid = openid;
        wx.setStorageSync('openid', openid);
      },
      fail: err => {
        console.error('获取openid失败:', err);
      }
    });
  }
});