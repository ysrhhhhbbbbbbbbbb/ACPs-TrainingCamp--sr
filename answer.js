Page({
  loadQuestions() {
    const db = wx.cloud.database()
    const nickName = this.data.nickName
    
    let query = db.collection('questions').orderBy('createTime', 'desc')
    if (this.data.showOnlyMine) {
      query = query.where({ nickName })
    }
    
    query.get()
      .then(res => {
        const questions = res.data.map(q => ({
          ...q,
          answers: (q.answers || []).map(a => ({
            ...a,
            likedBy: a.likedBy ? [...a.likedBy] : [],
            isLiked: a.likedBy && a.likedBy.includes(nickName)
          })),
          images: q.images || []
        }));
        this.setData({ questions });
      }).catch(err => {
        console.error('加载失败:', err);
        wx.showToast({ title: '数据加载失败', icon: 'none' });
      });
  },

  onShow() {
    const app = getApp();
    const userInfo = app.globalData.userInfo;
    if (userInfo) {
      this.setData({ 
        nickName: userInfo.nickName
      }, () => {
        this.loadQuestions();
      });
    }
  },

  data: {
    questions: [],
    currentQuestion: '',
    currentAnswers: {},
    currentImages: [],
    topAnswerIndices: {},
    nickName: '',
    showOnlyMine: false
  },
  
  toggleViewMode() {
    this.setData({
      showOnlyMine: !this.data.showOnlyMine
    }, () => {
      this.loadQuestions();
    });
  },
  
  goBack() {
    wx.navigateBack();
  },
  
  inputQuestion(e) {
    this.setData({
      currentQuestion: e.detail.value
    });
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
  
  submitQuestion() {
    if (this.data.currentQuestion.trim() === '' && this.data.currentImages.length === 0) {
      wx.showToast({ title: '问题和图片不能同时为空', icon: 'none' })
      return
    }

    const db = wx.cloud.database()
    const uploadPromises = this.data.currentImages.map(imagePath => 
      wx.cloud.uploadFile({
        cloudPath: `questions/${Date.now()}-${Math.random()}.png`,
        filePath: imagePath
      })
    );
    
    wx.showLoading({ title: '提交中...' });
    
    Promise.all(uploadPromises)
      .then(results => {
        const imageUrls = results.map(res => res.fileID);
        
        db.collection('questions').add({
          data: {
            question: this.data.currentQuestion,
            images: imageUrls,
            answers: [],
            createTime: db.serverDate(),
            nickName: this.data.nickName
          }
        }).then(() => {
          wx.showToast({ title: '提交成功' })
          this.setData({ currentQuestion: '', currentImages: [] }, () => {
            this.loadQuestions();
          });
        })
      })
      .catch(err => {
        console.error('上传失败:', err);
        wx.showToast({ title: '提交失败', icon: 'error' });
      })
      .finally(() => {
        wx.hideLoading();
      });
  },
  
  inputAnswer(e) {
    const questionId = e.currentTarget.dataset.questionId;
    const value = e.detail.value;
    this.setData({
      [`currentAnswers.${questionId}`]: value
    });
  },
  
  submitAnswer(e) {
    const questionId = e.currentTarget.dataset.questionId;
    if (!questionId) {
      wx.showToast({ title: '提交失败，问题ID缺失', icon: 'none' });
      return;
    }

    const answerContent = this.data.currentAnswers[questionId] || '';
    if (!answerContent.trim()) {
      wx.showToast({ title: '回答内容不能为空', icon: 'none' });
      return;
    }

    const db = wx.cloud.database();
    db.collection('questions').doc(questionId).update({
      data: {
        answers: db.command.push({
          answer: answerContent,
          likes: 0,
          createTime: db.serverDate(),
          nickName: this.data.nickName,
          likedBy: []
        })
      }
    }).then(() => {
      wx.showToast({ title: '回答成功' });
      this.setData({
        [`currentAnswers.${questionId}`]: ''
      }, () => {
        this.loadQuestions();
      });
    }).catch(err => {
      console.error('提交失败:', err);
      wx.showToast({ title: '提交失败，请重试', icon: 'none' });
    });
  },
  
  likeAnswer(e) {
    const { questionId, answerIndex } = e.currentTarget.dataset;
    if (!questionId) {
      console.error('questionId is empty', e.currentTarget.dataset);
      wx.showToast({ title: '操作失败，问题ID缺失', icon: 'none' });
      return;
    }
    
    const db = wx.cloud.database();
    const _ = db.command;
    const nickName = this.data.nickName;
    
    const question = this.data.questions.find(q => q._id === questionId);
    if (!question) {
      wx.showToast({ title: '问题不存在', icon: 'none' });
      return;
    }
    
    const answer = question.answers[answerIndex];
    if (!answer) {
      wx.showToast({ title: '回答不存在', icon: 'none' });
      return;
    }
    
    const likedBy = answer.likedBy || [];
    const isLiked = likedBy.includes(nickName);
    
    db.collection('questions').doc(questionId).update({
      data: {
        [`answers.${answerIndex}.likes`]: _.inc(isLiked ? -1 : 1),
        [`answers.${answerIndex}.likedBy`]: isLiked ? 
          _.pull(nickName) : 
          _.push(nickName)
      }
    }).then(() => {
      this.loadQuestions();
    }).catch(err => {
      console.error('点赞失败:', err);
      wx.showToast({ title: '点赞失败', icon: 'none' });
    });
  },
  
  topAnswer(e) {
    const questionIndex = e.currentTarget.dataset.questionIndex;
    const answerIndex = e.currentTarget.dataset.answerIndex;
    const topAnswerIndices = this.data.topAnswerIndices;
    const questions = this.data.questions;

    if (topAnswerIndices[questionIndex]!== undefined && topAnswerIndices[questionIndex]!== answerIndex) {
        wx.showToast({
            title: '操作失败，只能置顶一条回答',
            icon: 'none'
        });
        return;
    }
    questions[questionIndex].answers.forEach(ans => {
        ans.isTop = false;
    });
    if (topAnswerIndices[questionIndex] === answerIndex) {
        delete topAnswerIndices[questionIndex];
    } else {
        topAnswerIndices[questionIndex] = answerIndex;
        questions[questionIndex].answers[answerIndex].isTop = true;
    }
    this.setData({
        topAnswerIndices,
        questions
    });
  },
  
  deleteQuestion(e) {
    const questionId = e.currentTarget.dataset.questionId;
    const question = this.data.questions.find(q => q._id === questionId);
    
    if (question.nickName !== this.data.nickName) {
      wx.showToast({ title: '无权删除', icon: 'none' });
      return;
    }
    
    wx.cloud.database().collection('questions').doc(questionId).remove()
      .then(() => {
        wx.showToast({ title: '删除成功' });
        this.loadQuestions();
      })
  },
  
  deleteAnswer(e) {
    const questionId = e.currentTarget.dataset.questionId;
    const answerIndex = e.currentTarget.dataset.answerIndex;
    const question = this.data.questions.find(q => q._id === questionId);
    const answer = question.answers[answerIndex];
    
    if (answer.nickName !== this.data.nickName) {
      wx.showToast({ title: '无权删除', icon: 'none' });
      return;
    }
    
    const db = wx.cloud.database();
    const _ = db.command;
    
    db.collection('questions').doc(questionId).update({
      data: {
        answers: _.splice([answerIndex, 1])
      }
    }).then(() => {
      wx.showToast({ title: '删除成功' });
      this.loadQuestions();
    })
  }
});