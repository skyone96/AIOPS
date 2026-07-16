import os
try:
    from PIL import Image
    img = Image.open('frontend/public/icon.png')
    # Save as ICO with multiple resolutions for clean scaling on Windows
    img.save('frontend/public/icon.ico', format='ICO', sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    img.save('build/icon.ico', format='ICO', sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print('Icon converted successfully to .ico with multiple sizes')
except Exception as e:
    print(f'Error: {e}')

