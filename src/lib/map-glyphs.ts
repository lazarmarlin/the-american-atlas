import { placeKinds } from "@/lib/place-kinds";

function tree(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 5);
  g.lineTo(25, 16);
  g.lineTo(20, 16);
  g.lineTo(24, 22);
  g.lineTo(8, 22);
  g.lineTo(12, 16);
  g.lineTo(7, 16);
  g.closePath();
  g.fill();
  g.fillRect(14, 22, 4, 5);
}

function reservationMark(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(4, 24);
  g.quadraticCurveTo(10, 12, 16, 24);
  g.quadraticCurveTo(22, 13, 28, 24);
  g.closePath();
  g.fill();
  g.beginPath();
  g.arc(16, 10, 3.2, 0, Math.PI * 2);
  g.fill();
}

function statePark(g: CanvasRenderingContext2D) {
  g.fillRect(14.2, 20, 3.6, 7);
  g.lineWidth = 1.8;
  g.strokeRect(6.5, 6, 19, 13);
  g.beginPath();
  g.moveTo(16, 8.2);
  g.lineTo(21.5, 16.2);
  g.lineTo(10.5, 16.2);
  g.closePath();
  g.fill();
}

function bridge(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(5, 20);
  g.quadraticCurveTo(16, 6, 27, 20);
  g.stroke();
  g.fillRect(6, 12, 2.4, 10);
  g.fillRect(23.6, 12, 2.4, 10);
  g.fillRect(5, 20, 22, 2.2);
}

function plane(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 4);
  g.lineTo(19, 14);
  g.lineTo(28, 17);
  g.lineTo(28, 19.5);
  g.lineTo(19, 18);
  g.lineTo(17.5, 26);
  g.lineTo(20, 27.5);
  g.lineTo(16, 26.2);
  g.lineTo(12, 27.5);
  g.lineTo(14.5, 26);
  g.lineTo(13, 18);
  g.lineTo(4, 19.5);
  g.lineTo(4, 17);
  g.lineTo(13, 14);
  g.closePath();
  g.fill();
}

function house(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 6);
  g.lineTo(27, 15);
  g.lineTo(23, 15);
  g.lineTo(23, 26);
  g.lineTo(9, 26);
  g.lineTo(9, 15);
  g.lineTo(5, 15);
  g.closePath();
  g.fill();
}

function skyline(g: CanvasRenderingContext2D) {
  g.fillRect(5, 14, 5, 12);
  g.fillRect(12, 7, 6, 19);
  g.fillRect(20, 12, 6, 14);
}

function dome(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.arc(16, 16, 7, Math.PI, 0);
  g.fill();
  g.fillRect(8, 16, 16, 3);
  g.fillRect(6, 20, 20, 3);
  g.fillRect(15, 6, 2, 4);
}

function wave(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(4, 14);
  g.quadraticCurveTo(9, 8, 14, 14);
  g.quadraticCurveTo(19, 20, 24, 14);
  g.quadraticCurveTo(27, 11, 29, 13);
  g.stroke();
  g.beginPath();
  g.moveTo(4, 21);
  g.quadraticCurveTo(9, 15, 14, 21);
  g.quadraticCurveTo(19, 27, 24, 21);
  g.stroke();
}

/** A beach umbrella over a strip of sand. */
function umbrella(g: CanvasRenderingContext2D, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(5, 15);
  g.quadraticCurveTo(16, 1, 27, 15);
  g.closePath();
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(16, 14);
  g.lineTo(16, 26);
  g.stroke();
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(6, 27);
  g.quadraticCurveTo(16, 24, 26, 27);
  g.stroke();
}

function arrowhead(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 3);
  g.lineTo(28, 14);
  g.lineTo(24, 27);
  g.lineTo(8, 27);
  g.lineTo(4, 14);
  g.closePath();
  g.fill();
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.moveTo(16, 9);
  g.lineTo(22.5, 20);
  g.lineTo(9.5, 20);
  g.closePath();
  g.fill();
  g.restore();
}

function pines(g: CanvasRenderingContext2D) {
  const pine = (x: number, y: number, h: number) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + h * 0.55, y + h);
    g.lineTo(x - h * 0.55, y + h);
    g.closePath();
    g.fill();
  };
  pine(16, 4, 12);
  pine(8.5, 13, 10);
  pine(23.5, 13, 10);
}

function bird(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(3, 18);
  g.quadraticCurveTo(10, 8, 16, 16);
  g.quadraticCurveTo(22, 8, 29, 18);
  g.quadraticCurveTo(22, 15, 16, 19);
  g.quadraticCurveTo(10, 15, 3, 18);
  g.fill();
}

/** A register plaque with a star cut out of it. */
function plaque(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(9, 6);
  g.lineTo(23, 6);
  g.quadraticCurveTo(27, 6, 27, 10);
  g.lineTo(27, 22);
  g.quadraticCurveTo(27, 27, 23, 27);
  g.lineTo(9, 27);
  g.quadraticCurveTo(5, 27, 5, 22);
  g.lineTo(5, 10);
  g.quadraticCurveTo(5, 6, 9, 6);
  g.closePath();
  g.fill();
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.moveTo(16, 10);
  g.lineTo(17.6, 14.2);
  g.lineTo(22, 14.4);
  g.lineTo(18.6, 17.2);
  g.lineTo(19.6, 21.6);
  g.lineTo(16, 19.2);
  g.lineTo(12.4, 21.6);
  g.lineTo(13.4, 17.2);
  g.lineTo(10, 14.4);
  g.lineTo(14.4, 14.2);
  g.closePath();
  g.fill();
  g.restore();
}

function museumFront(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(4, 14);
  g.lineTo(16, 5);
  g.lineTo(28, 14);
  g.closePath();
  g.fill();
  g.fillRect(6, 14, 20, 12);
  g.clearRect(14, 18, 4, 8);
  g.fillRect(9, 17, 2, 5);
  g.fillRect(21, 17, 2, 5);
}

function basket(g: CanvasRenderingContext2D, color: string) {
  g.beginPath();
  g.moveTo(8, 13);
  g.lineTo(24, 13);
  g.lineTo(22, 26);
  g.lineTo(10, 26);
  g.closePath();
  g.fill();
  g.clearRect(9, 17, 14, 1.5);
  g.clearRect(9, 21, 14, 1.5);
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(16, 13, 6, Math.PI, 0);
  g.stroke();
}

function fish(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(5, 16);
  g.quadraticCurveTo(14, 8, 22, 16);
  g.quadraticCurveTo(14, 24, 5, 16);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(21, 16);
  g.lineTo(28, 10);
  g.lineTo(28, 22);
  g.closePath();
  g.fill();
}

function beaver(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.ellipse(16, 15, 9, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(12.4, 21, 2.4, 5);
  g.fillRect(17.2, 21, 2.4, 5);
  g.beginPath();
  g.arc(11, 8, 3, 0, Math.PI * 2);
  g.arc(21, 8, 3, 0, Math.PI * 2);
  g.fill();
}

function links(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2.4;
  g.beginPath();
  g.ellipse(12, 16, 5, 8, 0, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(20, 16, 5, 8, 0, 0, Math.PI * 2);
  g.stroke();
}

function mallFront(g: CanvasRenderingContext2D) {
  g.fillRect(3, 12, 26, 14);
  g.fillRect(3, 8, 26, 4);
  g.clearRect(6, 15, 4, 7);
  g.clearRect(14, 15, 4, 7);
  g.clearRect(22, 15, 4, 7);
}

function oval(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(16, 16, 10, 6, 0, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(16, 16, 4, 2.4, 0, 0, Math.PI * 2);
  g.stroke();
}

function tower(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 4);
  g.lineTo(20, 10);
  g.lineTo(18, 10);
  g.lineTo(20, 26);
  g.lineTo(12, 26);
  g.lineTo(14, 10);
  g.lineTo(12, 10);
  g.closePath();
  g.fill();
}

function flower(g: CanvasRenderingContext2D) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.beginPath();
    g.arc(16 + Math.cos(a) * 5, 15 + Math.sin(a) * 5, 3.2, 0, Math.PI * 2);
    g.fill();
  }
  g.fillRect(15, 18, 2, 8);
}

function mug(g: CanvasRenderingContext2D, color: string) {
  g.fillRect(8, 10, 12, 14);
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(20, 16, 4, -1, 1);
  g.stroke();
}

function column(g: CanvasRenderingContext2D) {
  g.fillRect(7, 8, 18, 3);
  g.fillRect(8, 22, 16, 3);
  g.fillRect(11, 11, 2.4, 11);
  g.fillRect(15, 11, 2.4, 11);
  g.fillRect(19, 11, 2.4, 11);
}

function loop(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(16, 14, 6, Math.PI * 0.1, Math.PI * 1.7);
  g.stroke();
  g.fillRect(6, 22, 20, 2);
}

function star(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 4);
  g.lineTo(19.2, 12);
  g.lineTo(28, 12.4);
  g.lineTo(21.2, 18);
  g.lineTo(23.4, 26.5);
  g.lineTo(16, 21.8);
  g.lineTo(8.6, 26.5);
  g.lineTo(10.8, 18);
  g.lineTo(4, 12.4);
  g.lineTo(12.8, 12);
  g.closePath();
  g.fill();
}

function diamond(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 5);
  g.lineTo(26, 16);
  g.lineTo(16, 27);
  g.lineTo(6, 16);
  g.closePath();
  g.fill();
}

function peak(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 5);
  g.lineTo(27, 25);
  g.lineTo(5, 25);
  g.closePath();
  g.fill();
}

function animal(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.arc(16, 18, 7, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(9, 14);
  g.lineTo(7, 6);
  g.lineTo(14, 12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(23, 14);
  g.lineTo(25, 6);
  g.lineTo(18, 12);
  g.closePath();
  g.fill();
  g.beginPath();
  g.ellipse(16, 23, 6, 3.2, 0, 0, Math.PI);
  g.fill();
}

function fork(g: CanvasRenderingContext2D) {
  g.fillRect(15, 12, 2, 14);
  g.fillRect(10, 6, 2, 8);
  g.fillRect(15, 6, 2, 8);
  g.fillRect(20, 6, 2, 8);
  g.beginPath();
  g.moveTo(10, 14);
  g.quadraticCurveTo(16, 16, 22, 14);
  g.lineTo(22, 12);
  g.quadraticCurveTo(16, 14, 10, 12);
  g.closePath();
  g.fill();
}

function plate(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(16, 18, 10, 6, 0, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(16, 18, 5, 3, 0, 0, Math.PI * 2);
  g.stroke();
}

function wineGlass(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(10, 6);
  g.lineTo(22, 6);
  g.lineTo(17, 16);
  g.quadraticCurveTo(16, 18, 15, 16);
  g.closePath();
  g.fill();
  g.fillRect(15, 16, 2, 8);
  g.fillRect(11, 24, 10, 2);
}

function barrel(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.ellipse(16, 16, 8, 10, 0, 0, Math.PI * 2);
  g.fill();
  g.clearRect(7, 12, 18, 2);
  g.clearRect(7, 18, 18, 2);
}

function screen(g: CanvasRenderingContext2D) {
  g.fillRect(6, 8, 20, 14);
  g.clearRect(8, 10, 16, 10);
  g.fillRect(14, 22, 4, 3);
  g.fillRect(10, 25, 12, 2);
}

function fortWall(g: CanvasRenderingContext2D) {
  g.fillRect(6, 14, 20, 12);
  g.fillRect(6, 10, 4, 6);
  g.fillRect(14, 10, 4, 6);
  g.fillRect(22, 10, 4, 6);
}

function flag(g: CanvasRenderingContext2D) {
  g.fillRect(8, 6, 2, 20);
  g.beginPath();
  g.moveTo(10, 6);
  g.lineTo(24, 10);
  g.lineTo(10, 14);
  g.closePath();
  g.fill();
}

/** A rounded headstone with a cross cut out. */
function headstone(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(9, 26);
  g.lineTo(9, 13);
  g.arc(16, 13, 7, Math.PI, 0);
  g.lineTo(23, 26);
  g.closePath();
  g.fill();
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.fillRect(15, 10, 2, 11);
  g.fillRect(12, 13, 8, 2);
  g.restore();
}

function falls(g: CanvasRenderingContext2D) {
  g.fillRect(8, 6, 16, 3);
  g.fillRect(11, 10, 2, 12);
  g.fillRect(15, 10, 2, 16);
  g.fillRect(19, 10, 2, 13);
}

function caveArch(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(5, 26);
  g.lineTo(5, 14);
  g.quadraticCurveTo(16, 2, 27, 14);
  g.lineTo(27, 26);
  g.lineTo(20, 26);
  g.lineTo(20, 16);
  g.quadraticCurveTo(16, 12, 12, 16);
  g.lineTo(12, 26);
  g.closePath();
  g.fill();
}

function roadBend(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(6, 24);
  g.quadraticCurveTo(8, 10, 16, 12);
  g.quadraticCurveTo(24, 14, 26, 6);
  g.stroke();
}

function riverCrossing(g: CanvasRenderingContext2D, color: string) {
  g.fillRect(4, 11, 24, 3);
  g.fillRect(8, 14, 2.4, 6);
  g.fillRect(21.6, 14, 2.4, 6);
  g.strokeStyle = color;
  g.lineWidth = 2;
  for (const y of [21, 26]) {
    g.beginPath();
    g.moveTo(4, y);
    g.quadraticCurveTo(10, y - 4, 16, y);
    g.quadraticCurveTo(22, y + 4, 28, y);
    g.stroke();
  }
}

function stateLine(g: CanvasRenderingContext2D) {
  for (let y = 4; y < 28; y += 6) g.fillRect(15, y, 2, 4);
  g.beginPath();
  g.moveTo(4, 16);
  g.lineTo(11, 11);
  g.lineTo(11, 21);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(28, 16);
  g.lineTo(21, 11);
  g.lineTo(21, 21);
  g.closePath();
  g.fill();
}

function rockArch(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(7, 27);
  g.lineTo(7, 17);
  g.quadraticCurveTo(16, 3, 25, 17);
  g.lineTo(25, 27);
  g.stroke();
}

function steam(g: CanvasRenderingContext2D, color: string) {
  g.beginPath();
  g.ellipse(16, 23, 11, 4.5, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 2;
  for (const x of [10, 16, 22]) {
    g.beginPath();
    g.moveTo(x, 17);
    g.quadraticCurveTo(x - 3, 13, x, 10);
    g.quadraticCurveTo(x + 3, 7, x, 4);
    g.stroke();
  }
}

function twinPeaks(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(3, 26);
  g.lineTo(12, 9);
  g.lineTo(16, 16);
  g.lineTo(21, 5);
  g.lineTo(29, 26);
  g.closePath();
  g.fill();
}

function passRoad(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(3, 22);
  g.lineTo(10, 7);
  g.lineTo(16, 15);
  g.lineTo(22, 7);
  g.lineTo(29, 22);
  g.closePath();
  g.fill();
  g.fillRect(3, 24, 26, 3);
}

function damWall(g: CanvasRenderingContext2D, color: string) {
  g.beginPath();
  g.moveTo(13, 6);
  g.lineTo(19, 6);
  g.lineTo(26, 27);
  g.lineTo(13, 27);
  g.closePath();
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 2;
  for (const y of [11, 17, 23]) {
    g.beginPath();
    g.moveTo(3, y);
    g.quadraticCurveTo(6, y - 2, 10, y);
    g.stroke();
  }
}

function lakeShape(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.ellipse(16, 17, 12, 8, -0.2, 0, Math.PI * 2);
  g.fill();
  g.clearRect(10, 15, 7, 1.6);
  g.clearRect(15, 19, 7, 1.6);
}

function shipHull(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(3, 19);
  g.lineTo(29, 19);
  g.lineTo(25, 26);
  g.lineTo(7, 26);
  g.closePath();
  g.fill();
  g.fillRect(10, 13, 12, 5);
  g.fillRect(14, 8, 4, 5);
  g.fillRect(19, 5, 1.6, 8);
}

function locomotive(g: CanvasRenderingContext2D) {
  g.fillRect(4, 13, 16, 9);
  g.fillRect(18, 8, 9, 14);
  g.fillRect(7, 7, 4, 6);
  for (const x of [8, 15, 23]) {
    g.beginPath();
    g.arc(x, 24, 3, 0, Math.PI * 2);
    g.fill();
  }
}

function planeOnStand(g: CanvasRenderingContext2D) {
  g.save();
  g.translate(16, 14);
  g.scale(0.72, 0.72);
  g.translate(-16, -16);
  plane(g);
  g.restore();
  g.fillRect(15, 23, 2, 3);
  g.fillRect(9, 26, 14, 2.4);
}

function rocket(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 3);
  g.quadraticCurveTo(22, 9, 21, 21);
  g.lineTo(11, 21);
  g.quadraticCurveTo(10, 9, 16, 3);
  g.fill();
  g.beginPath();
  g.moveTo(11, 15);
  g.lineTo(6, 24);
  g.lineTo(11, 22);
  g.fill();
  g.beginPath();
  g.moveTo(21, 15);
  g.lineTo(26, 24);
  g.lineTo(21, 22);
  g.fill();
  g.fillRect(13, 23, 6, 4);
  g.clearRect(14.5, 10, 3, 3);
}

function observatoryDome(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.arc(16, 18, 10, Math.PI, 0);
  g.fill();
  g.fillRect(6, 18, 20, 8);
  g.clearRect(15, 8, 3, 10);
  g.save();
  g.translate(18, 11);
  g.rotate(-0.7);
  g.fillRect(-1.5, -9, 3.5, 9);
  g.restore();
}

function compassRose(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(16, 16, 11, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(16, 4);
  g.lineTo(19, 16);
  g.lineTo(16, 28);
  g.lineTo(13, 16);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(4, 16);
  g.lineTo(16, 13.5);
  g.lineTo(28, 16);
  g.lineTo(16, 18.5);
  g.closePath();
  g.fill();
}

function ghostShape(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(7, 27);
  g.lineTo(7, 14);
  g.arc(16, 14, 9, Math.PI, 0);
  g.lineTo(25, 27);
  g.lineTo(22, 24);
  g.lineTo(19, 27);
  g.lineTo(16, 24);
  g.lineTo(13, 27);
  g.lineTo(10, 24);
  g.closePath();
  g.fill();
  g.clearRect(11.5, 12, 3, 4);
  g.clearRect(17.5, 12, 3, 4);
}

function heritageEmblem(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(16, 16, 11.5, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(16, 7);
  g.lineTo(25, 16);
  g.lineTo(16, 25);
  g.lineTo(7, 16);
  g.closePath();
  g.fill();
}

function snowflake(g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 2.2;
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    g.beginPath();
    g.moveTo(16 + Math.cos(a) * 12, 16 + Math.sin(a) * 12);
    g.lineTo(16 - Math.cos(a) * 12, 16 - Math.sin(a) * 12);
    g.stroke();
  }
  g.lineCap = "butt";
}

function mortarboard(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(16, 6);
  g.lineTo(30, 13);
  g.lineTo(16, 20);
  g.lineTo(2, 13);
  g.closePath();
  g.fill();
  g.fillRect(9, 16, 14, 7);
  g.fillRect(26, 13, 1.6, 9);
}

function ferryBoat(g: CanvasRenderingContext2D, color: string) {
  g.beginPath();
  g.moveTo(4, 16);
  g.lineTo(28, 16);
  g.lineTo(25, 22);
  g.lineTo(7, 22);
  g.closePath();
  g.fill();
  g.fillRect(9, 10, 14, 5);
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(3, 26);
  g.quadraticCurveTo(9.5, 22, 16, 26);
  g.quadraticCurveTo(22.5, 30, 29, 26);
  g.stroke();
}

/** A broken wall: an arch with its top gone, a few fallen stones. */
/** An empty building: a block with a sagging roof line and dark, broken windows. */
function brokenWindows(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(5, 27);
  g.lineTo(5, 10);
  g.lineTo(16, 5);
  g.lineTo(27, 10);
  g.lineTo(27, 27);
  g.closePath();
  g.fill();
  // Windows: two boarded, one broken, and the door.
  g.clearRect(8.5, 13, 4, 4);
  g.clearRect(19.5, 13, 4, 4);
  g.clearRect(14, 20, 4, 7);
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(19.5, 13);
  g.lineTo(23.5, 17);
  g.moveTo(8.5, 15);
  g.lineTo(12.5, 15);
  g.stroke();
}

function ruinedWall(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(4, 27);
  g.lineTo(4, 9);
  g.lineTo(8, 11);
  g.lineTo(11, 7);
  g.lineTo(13, 12);
  g.lineTo(13, 27);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(19, 27);
  g.lineTo(19, 15);
  g.lineTo(22, 12);
  g.lineTo(25, 16);
  g.lineTo(28, 14);
  g.lineTo(28, 27);
  g.closePath();
  g.fill();
  g.fillRect(14.5, 24, 3, 3);
  g.fillRect(15.5, 20.5, 2.5, 2.5);
  g.clearRect(6, 15, 3, 4);
  g.clearRect(22, 19, 3, 4);
}

/** Where a building stood: its outline in dashes, nothing inside. */
function lostOutline(g: CanvasRenderingContext2D) {
  g.save();
  g.lineWidth = 2.6;
  g.setLineDash([3.2, 2.4]);
  g.strokeStyle = g.fillStyle as string;
  g.beginPath();
  g.moveTo(5, 27);
  g.lineTo(5, 13);
  g.lineTo(16, 5);
  g.lineTo(27, 13);
  g.lineTo(27, 27);
  g.closePath();
  g.stroke();
  g.restore();
  g.beginPath();
  g.arc(16, 19, 2.6, 0, Math.PI * 2);
  g.fill();
}

/** A stretch of track running off into the distance. */
function railTrack(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(9, 28);
  g.lineTo(14, 4);
  g.lineTo(15.6, 4);
  g.lineTo(11.6, 28);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(20.4, 28);
  g.lineTo(16.4, 4);
  g.lineTo(18, 4);
  g.lineTo(23, 28);
  g.closePath();
  g.fill();
  for (const [y, w] of [[25, 15], [19.5, 11], [14.5, 8], [10, 6], [6.2, 4.4]] as const) g.fillRect(16 - w / 2, y, w, 1.8);
}

function tunnelPortal(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.moveTo(3, 27);
  g.lineTo(3, 15);
  g.quadraticCurveTo(16, 0, 29, 15);
  g.lineTo(29, 27);
  g.lineTo(23, 27);
  g.lineTo(23, 17);
  g.quadraticCurveTo(16, 8, 9, 17);
  g.lineTo(9, 27);
  g.closePath();
  g.fill();
  g.fillRect(15, 21, 2, 3);
  g.fillRect(15, 25.5, 2, 1.5);
}

function drawKind(g: CanvasRenderingContext2D, kind: string, color: string) {
  g.fillStyle = color;
  g.strokeStyle = color;
  if (kind === "park-national") arrowhead(g);
  else if (kind === "park-state") statePark(g);
  else if (kind === "reservation") reservationMark(g);
  else if (kind === "forest") pines(g);
  else if (kind === "refuge") bird(g);
  else if (kind.startsWith("park")) tree(g);
  else if (kind.startsWith("span") || kind === "bridge") bridge(g, color);
  else if (kind.startsWith("airport")) plane(g);
  else if (kind === "capitol" || kind === "president") dome(g);
  else if (kind === "seashore") wave(g, color);
  else if (kind === "beach") umbrella(g, color);
  else if (kind === "stadium") oval(g, color);
  else if (kind === "lighthouse") tower(g);
  else if (kind === "garden") flower(g);
  else if (kind === "brewery") mug(g, color);
  else if (kind === "winery") wineGlass(g);
  else if (kind === "distillery") barrel(g);
  else if (kind === "register") plaque(g);
  else if (kind === "museum") museumFront(g);
  else if (kind === "historic") column(g);
  else if (kind === "battlefield") flag(g);
  else if (kind === "cemetery") headstone(g);
  else if (kind === "amusement") loop(g, color);
  else if (kind === "drivein") screen(g);
  else if (kind === "fort") fortWall(g);
  else if (kind === "market") basket(g, color);
  else if (kind === "outfitter") fish(g);
  else if (kind === "bucee") beaver(g);
  else if (kind === "chain") links(g, color);
  else if (kind === "city") skyline(g);
  else if (kind === "food") fork(g);
  else if (kind === "diner") plate(g, color);
  else if (kind === "zoo") animal(g);
  else if (kind === "town") house(g);
  else if (kind === "mall") mallFront(g);
  else if (kind === "roadside") star(g);
  else if (kind === "highpoint") peak(g);
  else if (kind === "waterfall") falls(g);
  else if (kind === "cave") caveArch(g);
  else if (kind === "drive") roadBend(g, color);
  else if (kind === "crossing") riverCrossing(g, color);
  else if (kind === "stateline") stateLine(g);
  else if (kind === "landmark") rockArch(g, color);
  else if (kind === "hotspring") steam(g, color);
  else if (kind === "peak") twinPeaks(g);
  else if (kind === "pass") passRoad(g);
  else if (kind === "dam") damWall(g, color);
  else if (kind === "lake") lakeShape(g);
  else if (kind === "ship") shipHull(g);
  else if (kind === "railroad") locomotive(g);
  else if (kind === "aviation") planeOnStand(g);
  else if (kind === "space") rocket(g);
  else if (kind === "observatory") observatoryDome(g);
  else if (kind === "geo") compassRose(g, color);
  else if (kind === "ghost") ghostShape(g);
  else if (kind === "unesco") heritageEmblem(g, color);
  else if (kind === "ski") snowflake(g, color);
  else if (kind === "college") mortarboard(g);
  else if (kind === "ferry") ferryBoat(g, color);
  else if (kind === "tunnel") tunnelPortal(g);
  else if (kind === "ruins") ruinedWall(g);
  else if (kind === "derelict") brokenWindows(g);
  else if (kind === "lost") lostOutline(g);
  else if (kind === "railtrail") railTrack(g);
  else diamond(g);
}

export function glyphImage(kind: string, color: string, saved: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("No canvas");
  if (saved) {
    g.strokeStyle = "#e23d2b";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(16, 16, 14.5, 0, Math.PI * 2);
    g.stroke();
  }
  drawKind(g, kind, color);
  return g.getImageData(0, 0, 32, 32);
}

const urls = new Map<string, string>();

export function glyphUrl(kind: string, color: string) {
  const key = `${kind}:${color}`;
  const cached = urls.get(key);
  if (cached) return cached;
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext("2d");
  if (!g) return "";
  drawKind(g, kind, color);
  const url = canvas.toDataURL();
  urls.set(key, url);
  return url;
}

export function glyphKinds() {
  return placeKinds.map((kind) => kind.id);
}
