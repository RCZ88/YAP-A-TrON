import sounddevice as sd
from scipy.io.wavfile import write
import tempfile

SAMPLE_RATE = 16000

def record_audio(duration=10):
    audio = sd.rec(int(duration * SAMPLE_RATE),
                    samplerate=SAMPLE_RATE,
                    channels=1,
                    dtype="int16")
    sd.wait()

    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
    write(temp_file.name, SAMPLE_RATE, audio)

    return temp_file.name