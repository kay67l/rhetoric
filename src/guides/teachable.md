time: 15
for: training a model yourself, and seeing where bias comes from

## First steps
- [ ] Press **Get Started** and choose **Image Project**, then the standard image model.
- [ ] Name two classes, for example "pen" and "phone".
- [ ] For each one, hold **Hold to Record** and move the object about. Take 50 or more pictures.
- [ ] Press **Train Model** and keep the tab open.
- [ ] Try it in the **Preview** with the camera or a file. The bars show how sure it is.
- [ ] Add a third class with nothing in the picture. Without it, the model must always choose one of the two.

## Everything it can do
- Models for pictures, sounds and poses.
- **Advanced** lets you set the epochs, the batch size and the learning rate.
- **Export Model** to use it in a web page, in Python, or on a small device.

## Try these
- [ ] Take all pictures of the pen on a white table and all pictures of the phone on a dark one. Then swap the tables.
  > It often answers wrongly: it learned the table, not the object. Hidden patterns in the data are one way that bias starts.
- [ ] Give one class 10 pictures and the other 200. What happens?
  > It leans towards the class with more examples.
- [ ] Test it on the hands of several friends. Is it equally good for everybody?
  > Write down the score for each person. An average can hide that it fails for some.

## Tips
- The site opens in your browser, because it needs the camera.
- Training happens in your own browser. Only save or upload a model if everybody in the pictures agrees.
