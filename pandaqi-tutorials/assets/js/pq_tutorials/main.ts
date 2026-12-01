import Images from "./images"
import Navigation from "./navigation"
import Quiz from "./quiz"
import ThemeSwitcher from "./themeSwitcher"

const images = new Images();
const navigation = new Navigation();
const quiz = new Quiz();
const themeSwitcher = new ThemeSwitcher();

// @ts-ignore
window.PQ_TUTORIALS = {
    images: images,
    navigation: navigation,
    quiz: quiz,
    themeSwitcher: themeSwitcher
}