import { createGame, deleteGame, duplicateGame, getGame, listGameOptions, listGames, listGamePhotos, listRounds, setAdminPin, setRoundScreenStatus, updateGame } from "./games";
import { createDevice, deletePrize, reorderPrizes, revokeDevice, rotateDeviceLink, savePrize } from "./prizes-devices";
import { createOrgDevice, getDeviceHome, listDevices, setDevicePin, switchDeviceGame, unlockDevice, updateDevice } from "./devices";
import { checkWordAnswers, getLiveOverallRanking, getLivePlayer, getLiveRoom, getLiveTelao, joinLiveRoom, runLiveCommand, runLivePlayerAction } from "./live";
import { answerOnlineQuiz, drawOnlinePrize, getOnlineGame, getOnlinePuzzle, saveOnlinePuzzle, sendOnlineCode, startOnlineRound, verifyOnlineCode } from "./online";
import { getVisitorPhotoGame, getVisitorScreen, startVisitorPhoto, uploadVisitorPhoto, listMyVisitorPhotos, setMyVisitorPhotoSlide, deleteMyVisitorPhoto } from "./visitor-photo";
import { uploadTotemPhoto, getTotemSlideshow, getTotemScreenPhotos, setTotemScreenStatus, answerTotemQuiz, drawTotemPrize, getTotemQuizRanking, getTotemAdminData, getTotemGame, registerTotemPlayer, saveTotemPuzzle, saveTotemQuickEdit, unlockTotemAdmin } from "./totem";

// Órbita Play (spec 0204).
export const playRouter = {
  listGames,
  getGame,
  listGameOptions,
  createGame,
  duplicateGame,
  updateGame,
  setAdminPin,
  deleteGame,
  listRounds,
  listGamePhotos,
  setRoundScreenStatus,
  savePrize,
  deletePrize,
  reorderPrizes,
  createDevice,
  revokeDevice,
  rotateDeviceLink,
  listDevices,
  createOrgDevice,
  updateDevice,
  setDevicePin,
  device: {
    home: getDeviceHome,
    unlock: unlockDevice,
    switchGame: switchDeviceGame,
  },
  totem: {
    getGame: getTotemGame,
    register: registerTotemPlayer,
    draw: drawTotemPrize,
    unlock: unlockTotemAdmin,
    adminData: getTotemAdminData,
    quickEdit: saveTotemQuickEdit,
    answerQuiz: answerTotemQuiz,
    ranking: getTotemQuizRanking,
    photo: uploadTotemPhoto,
    slideshow: getTotemSlideshow,
    screenPhotos: getTotemScreenPhotos,
    setScreenStatus: setTotemScreenStatus,
    savePuzzle: saveTotemPuzzle,
    visitorScreen: getVisitorScreen,
  },
  visitorPhoto: {
    getGame: getVisitorPhotoGame,
    start: startVisitorPhoto,
    upload: uploadVisitorPhoto,
    listMine: listMyVisitorPhotos,
    setMySlide: setMyVisitorPhotoSlide,
    deleteMine: deleteMyVisitorPhoto,
  },
  online: {
    getGame: getOnlineGame,
    start: startOnlineRound,
    sendCode: sendOnlineCode,
    verifyCode: verifyOnlineCode,
    draw: drawOnlinePrize,
    answerQuiz: answerOnlineQuiz,
    savePuzzle: saveOnlinePuzzle,
    loadPuzzle: getOnlinePuzzle,
  },
  live: {
    telao: getLiveTelao,
    command: runLiveCommand,
    room: getLiveRoom,
    join: joinLiveRoom,
    player: getLivePlayer,
    playerAction: runLivePlayerAction,
    overallRanking: getLiveOverallRanking,
    checkAnswers: checkWordAnswers,
  },
};
