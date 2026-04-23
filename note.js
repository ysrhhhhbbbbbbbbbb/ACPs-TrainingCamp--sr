// pages/note/note.js
const db = wx.cloud.database();
const notesCollection = db.collection('notes');
const app = getApp();

Page({
  data: {
    notes: [],
    currentNote: '',
    currentComment: '',
    currentImages: [],
    sortType: 'time',
    userInfo: null,
    openid: ''
  },

  onLoad() {
    this.setData({ userInfo: app.globalData.userInfo });
    this.getOpenid();
    this.loadNotes();
  },

  async getOpenid() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'login'
      });
      this.setData({
        openid: res.result.openid
      });
      app.globalData.openid = res.result.openid;
    } catch (err) {
      console.error('获取 openid 失败:', err);
    }
  },

  async loadNotes() {
    wx.showLoading({ title: '加载中...' });
    try {
      const res = await notesCollection.orderBy('createdAt', 'desc').get();
      const userInfo = this.data.userInfo;
      const openid = this.data.openid;
      
      const notes = res.data.map(note => {
        // 自动适配云存储头像 URL（无需额外处理）
        if (note.image && (!note.images || note.images.length === 0)) {
          note.images = [note.image];
        }
        
        let isLiked = false;
        if (userInfo && note.likedBy && note.likedBy.includes(userInfo.nickName)) {
          isLiked = true;
        }
        
        const isOwner = note.openid === openid;
        
        return {
          ...note,
          isLiked,
          isOwner
        };
      });
      this.setData({ notes });
    } catch (err) {
      wx.showToast({ title: '加载失败', icon: 'error' });
    }
    wx.hideLoading();
  },

  goBack() {
    wx.navigateBack();
  },

  inputNote(e) {
    this.setData({ currentNote: e.detail.value });
  },

  chooseImage() {
    wx.chooseImage({
      count: 9,
      success: (res) => {
        const newImages = [...this.data.currentImages, ...res.tempFilePaths];
        this.setData({
          currentImages: newImages
        });
      }
    });
  },
  
  removeImage(e) {
    const index = e.currentTarget.dataset.index;
    const newImages = [...this.data.currentImages];
    newImages.splice(index, 1);
    this.setData({
      currentImages: newImages
    });
  },

  async submitNote() {
    const userInfo = app.globalData.userInfo;
    const openid = this.data.openid;
    
    if (!userInfo || !openid) {
      wx.navigateTo({ url: '/pages/login/login' });
      return;
    }
    
    if (!this.data.currentNote.trim() && this.data.currentImages.length === 0) {
      wx.showToast({ title: '内容和图片不能同时为空', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '发布中...' });
    
    try {
      const uploadPromises = this.data.currentImages.map(imagePath => 
        wx.cloud.uploadFile({
          cloudPath: `notes/${Date.now()}-${Math.random()}.png`,
          filePath: imagePath
        })
      );
      
      const results = await Promise.all(uploadPromises);
      const imageUrls = results.map(res => res.fileID);

      await notesCollection.add({
        data: {
          content: this.data.currentNote,
          images: imageUrls,
          likes: 0,
          comments: [],
          likedBy: [],
          userInfo: userInfo, // 已包含云存储头像 URL（fileID）
          openid: openid,
          createdAt: db.serverDate()
        }
      });

      this.setData({ currentNote: '', currentImages: [] });
      wx.showToast({ title: '发布成功' });
      this.loadNotes();
    } catch (err) {
      console.error('发布失败:', err);
      wx.showToast({ title: '发布失败', icon: 'error' });
    }
    wx.hideLoading();
  },

  inputComment(e) {
    this.setData({ currentComment: e.detail.value });
  },

  async submitComment(e) {
    const userInfo = app.globalData.userInfo;
    if (!userInfo) {
      wx.navigateTo({ url: '/pages/login/login' });
      return;
    }
    
    const noteId = e.currentTarget.dataset.noteId;
    const newComment = this.data.currentComment.trim();
    
    if (!newComment) {
      wx.showToast({ title: '评论不能为空', icon: 'none' });
      return;
    }

    try {
      await notesCollection.doc(noteId).update({
        data: {
          comments: db.command.push({
            content: newComment,
            userInfo: userInfo, // 已包含云存储头像 URL（fileID）
            createdAt: db.serverDate()
          })
        }
      });
      
      this.setData({ currentComment: '' });
      this.loadNotes();
    } catch (err) {
      wx.showToast({ title: '评论失败', icon: 'error' });
    }
  },

  async likeNote(e) {
    const userInfo = app.globalData.userInfo;
    if (!userInfo) {
      wx.navigateTo({ url: '/pages/login/login' });
      return;
    }
    
    const noteId = e.currentTarget.dataset.noteId;
    const userId = userInfo.nickName;

    try {
      const noteDoc = notesCollection.doc(noteId);
      const noteRes = await noteDoc.get();
      const noteData = noteRes.data;
      const likedBy = noteData.likedBy || [];
      
      if (likedBy.includes(userId)) {
        await noteDoc.update({
          data: {
            likes: db.command.inc(-1),
            likedBy: db.command.pull(userId)
          }
        });
      } else {
        await noteDoc.update({
          data: {
            likes: db.command.inc(1),
            likedBy: db.command.push(userId)
          }
        });
      }
      
      this.loadNotes();
    } catch (err) {
      wx.showToast({ title: '操作失败', icon: 'error' });
    }
  },

  changeSort(e) {
    this.setData({ sortType: e.detail.value });
    if (e.detail.value === 'likes') {
      this.setData({
        notes: this.data.notes.sort((a, b) => b.likes - a.likes)
      });
    } else {
      this.loadNotes();
    }
  },
  
  async deleteNote(e) {
    const noteId = e.currentTarget.dataset.noteId;
    const openid = this.data.openid;
    
    if (!openid) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    
    try {
      const noteRes = await notesCollection.doc(noteId).get();
      const note = noteRes.data;
      
      if (note.openid !== openid) {
        wx.showToast({ title: '只能删除自己的笔记', icon: 'none' });
        return;
      }
      
      wx.showModal({
        title: '确认删除',
        content: '确定要删除这条笔记吗？',
        success: async (res) => {
          if (res.confirm) {
            wx.showLoading({ title: '删除中...' });
            
            try {
              if (note.images && note.images.length > 0) {
                await wx.cloud.deleteFile({
                  fileList: note.images
                });
              }
              
              await notesCollection.doc(noteId).remove();
              
              wx.showToast({ title: '删除成功' });
              this.loadNotes();
            } catch (err) {
              console.error('删除失败:', err);
              wx.showToast({ title: '删除失败', icon: 'error' });
            } finally {
              wx.hideLoading();
            }
          }
        }
      });
    } catch (err) {
      console.error('获取笔记失败:', err);
      wx.showToast({ title: '操作失败', icon: 'error' });
    }
  }
});