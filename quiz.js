Page({
  goToTeacherPage() {
    wx.navigateTo({
      url: '/pages/teacher-quiz/teacher-quiz'
    });
  },
  goToStudentPage() {
    wx.navigateTo({
      url: '/pages/student-quiz/student-quiz'
    });
  },
  goBack() {
    wx.navigateTo({
      url: '/pages/index/index'
    });
  }
});