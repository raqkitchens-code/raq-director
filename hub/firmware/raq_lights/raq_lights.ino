// لوحة أنوار عيلة راق
// بتستقبل من المحطة على سلك يو إس بي سطور بالشكل ده:  L <رقم الروبوت 0..3> <القوة 0..255>
// وبتنوّر شريط الروبوت ده بالقوة دي. ولو مفيش أوامر لمدة ثانيتين، كل الأنوار بتطفي لوحدها.
// اللوحة: أي لوحة أردوينو (نانو أو أونو) أو إي إس بي ٣٢.
// الأنوار: ٤ شرايط ليد بتتبرمج (نوع WS2812B)، كل شريط على رجل لوحده.
// المكتبة المطلوبة: Adafruit NeoPixel (من مدير المكتبات في برنامج أردوينو).

#include <Adafruit_NeoPixel.h>

const uint8_t PINS[4] = {5, 6, 9, 10};      // رجول البيانات للأربع شرايط
const uint16_t LEDS_PER_ROBOT = 15;          // عدد اللمبات في كل شريط (متر واحد ٦٠ لمبة مقسوم على ٤)
// لون كل روبوت: رشيد، لمعة، وقار، الأسطى
const uint8_t COLORS[4][3] = {{255, 170, 60}, {255, 220, 120}, {255, 140, 40}, {255, 190, 80}};

Adafruit_NeoPixel strips[4] = {
  Adafruit_NeoPixel(LEDS_PER_ROBOT, PINS[0], NEO_GRB + NEO_KHZ800),
  Adafruit_NeoPixel(LEDS_PER_ROBOT, PINS[1], NEO_GRB + NEO_KHZ800),
  Adafruit_NeoPixel(LEDS_PER_ROBOT, PINS[2], NEO_GRB + NEO_KHZ800),
  Adafruit_NeoPixel(LEDS_PER_ROBOT, PINS[3], NEO_GRB + NEO_KHZ800),
};
uint8_t level[4] = {0, 0, 0, 0};
unsigned long lastMsg = 0;
char line[24];
uint8_t len = 0;

void show(uint8_t i) {
  uint8_t v = level[i];
  for (uint16_t p = 0; p < LEDS_PER_ROBOT; p++) {
    strips[i].setPixelColor(p, strips[i].Color(COLORS[i][0] * v / 255, COLORS[i][1] * v / 255, COLORS[i][2] * v / 255));
  }
  strips[i].show();
}

void setup() {
  Serial.begin(115200);
  for (uint8_t i = 0; i < 4; i++) { strips[i].begin(); strips[i].setBrightness(200); show(i); }
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      line[len] = 0;
      int i, v;
      if (sscanf(line, "L %d %d", &i, &v) == 2 && i >= 0 && i < 4) {
        level[i] = constrain(v, 0, 255);
        show(i);
        lastMsg = millis();
      }
      len = 0;
    } else if (len < sizeof(line) - 1) {
      line[len++] = c;
    }
  }
  if (millis() - lastMsg > 2000) {
    for (uint8_t i = 0; i < 4; i++) if (level[i]) { level[i] = 0; show(i); }
  }
}
