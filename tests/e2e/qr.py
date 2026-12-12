import sys, cv2
img = cv2.imread(sys.argv[1])
d = cv2.QRCodeDetector()
for scale in (1, 2, 3):
    im = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    val, pts, _ = d.detectAndDecode(im)
    if val: print(val); break
else:
    print("NO_QR")
