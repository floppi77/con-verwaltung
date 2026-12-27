// Texte zur Con (Infotext, Datenschutz, Zahlungsinfo) dürfen **fett**, *kursiv*, Listen, Überschriften und Links enthalten
// (Schreibweise und Regeln: public/textformat.js – dasselbe Modul zeichnet die Seiten). In Mails, Berichten und Platzhaltern
// steht Klartext: ohne Sternchen und Rauten, Links als „Text (https://…)“, Listenpunkte als „• “.
// @ts-ignore – reines JavaScript-Modul der Oberfläche; ohne Typen, nur diese eine Funktion wird gebraucht
import { plainText } from '../public/textformat.js';
export const plain = (text: string): string => plainText(text);
